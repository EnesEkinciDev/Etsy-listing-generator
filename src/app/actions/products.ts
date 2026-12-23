"use server";
import { requireAnyModule } from "@/lib/auth/access";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import sharp, { type Metadata } from "sharp";
import { z } from "zod";
import { audit, getRepository, getStorage } from "@/lib/data";
import { checkReadyToPublish, requiresUserApproval } from "@/lib/domain/readiness";
import { LIFECYCLE_STATUSES, PRODUCT_TYPE_LABELS, PRODUCT_TYPES, REPEAT_TYPES } from "@/lib/domain/types";
import { getActiveShop } from "@/lib/data/shops";
import { checkGeneralReadiness } from "@/lib/domain/product-categories";
import { BUSINESS_TYPE_LABELS, isFigureType, sellableTypesFor } from "@/lib/domain/shops";
import { figureReadiness } from "@/lib/services/figures";

export interface ActionState {
  error?: string;
  ok?: string;
  fieldErrors?: Record<string, string>;
  details?: string[];
}

const optText = z
  .string()
  .trim()
  .max(200)
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional();
const optNum = z
  .union([z.literal(""), z.coerce.number().positive("Pozitif bir sayı girin.")])
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional();

const productSchema = z
  .object({
    name: z.string().trim().min(2, "Ürün adı en az 2 karakter olmalı.").max(120),
    productType: z.enum(PRODUCT_TYPES),
    collectionId: optText,
    repeatType: z
      .union([z.literal(""), z.enum(REPEAT_TYPES)])
      .transform((v) => (v === "" ? null : v))
      .nullable()
      .optional(),
    repeatWidthIn: optNum,
    repeatHeightIn: optNum,
    primaryKeyword: optText,
    targetRoom: optText,
    designStyle: optText,
    targetMarket: z.string().trim().min(2).max(10).default("US"),
    processingTimeDays: z
      .union([z.literal(""), z.coerce.number().int().min(0).max(60)])
      .transform((v) => (v === "" ? null : v))
      .nullable()
      .optional(),
    productionLocation: optText,
    notes: z.string().trim().max(4000).optional().transform((v) => (v ? v : null)),
  })
  .superRefine((v, ctx) => {
    // Seamless ve mural ürünler karıştırılmaz (spec §37.5)
    if (v.productType === "WALLPAPER_MURAL" && v.repeatType && v.repeatType !== "NONE")
      ctx.addIssue({ code: "custom", path: ["repeatType"], message: "Mural ürünlerde tekrar tipi seçilemez." });
    if (v.productType === "SEAMLESS_WALLPAPER" && v.repeatType === "NONE")
      ctx.addIssue({ code: "custom", path: ["repeatType"], message: "Seamless ürün tekrarsız olamaz." });
    if ((v.repeatWidthIn === null) !== (v.repeatHeightIn === null) && v.repeatWidthIn !== undefined)
      ctx.addIssue({ code: "custom", path: ["repeatHeightIn"], message: "Tekrar genişliği ve yüksekliği birlikte girilmeli." });
  });

function parseProduct(formData: FormData) {
  const raw = Object.fromEntries(
    ["name", "productType", "collectionId", "repeatType", "repeatWidthIn", "repeatHeightIn", "primaryKeyword", "targetRoom", "designStyle", "targetMarket", "processingTimeDays", "productionLocation", "notes"].map(
      (k) => [k, formData.get(k) ?? undefined],
    ),
  );
  return productSchema.safeParse(raw);
}

/** Ürün tipi etkin mağazanın iş modeline uymalı (duvar kâğıdı ve figür karışmaz). */
async function typeAllowed(productType: (typeof PRODUCT_TYPES)[number]): Promise<string | null> {
  const shop = await getActiveShop();
  if (sellableTypesFor(shop.businessType).includes(productType)) return null;
  return `“${PRODUCT_TYPE_LABELS[productType]}” bu mağazanın iş modeline (${BUSINESS_TYPE_LABELS[shop.businessType]}) uymuyor.`;
}

function fieldErrors(err: z.ZodError) {
  const out: Record<string, string> = {};
  for (const i of err.issues) out[String(i.path[0] ?? "form")] ??= i.message;
  return out;
}

export async function createProductAction(_: ActionState, formData: FormData): Promise<ActionState> {
  await requireAnyModule("products", "design-studio");
  const parsed = parseProduct(formData);
  if (!parsed.success) return { error: "Formu kontrol edin.", fieldErrors: fieldErrors(parsed.error) };
  const typeError = await typeAllowed(parsed.data.productType);
  if (typeError) return { error: typeError, fieldErrors: { productType: typeError } };
  const repo = await getRepository();
  const v = parsed.data;
  const general = v.productType === "GENERAL";
  const categoryId = formData.get("categoryId");
  const category = general && typeof categoryId === "string" && categoryId ? await repo.get("productCategories", categoryId).catch(() => null) : null;
  if (general && !category) return { error: "Ürün çeşidi seçin.", fieldErrors: { categoryId: "Ürün çeşidi seçin." } };
  const product = await repo.createProduct({
    name: v.name,
    productType: v.productType,
    collectionId: v.collectionId ?? null,
    repeatType: v.productType === "WALLPAPER_MURAL" ? "NONE" : (v.repeatType ?? null),
    repeatWidthIn: v.repeatWidthIn ?? null,
    repeatHeightIn: v.repeatHeightIn ?? null,
    primaryKeyword: v.primaryKeyword ?? null,
    targetRoom: v.targetRoom ?? null,
    designStyle: v.designStyle ?? null,
    targetMarket: v.targetMarket,
    processingTimeDays: v.processingTimeDays ?? null,
    productionLocation: v.productionLocation ?? null,
    notes: v.notes,
    status: "DISCOVERED",
    etsyListingId: null,
    opportunityScore: null,
    dataConfidence: null,
  });
  if (category) await repo.insert("generalSpecs", [{ productId: product.id, categoryId: category.id, title: null, description: null, tags: [], materials: null }]);
  await audit("product.create", "product", product.id, { sku: product.sku, category: category?.name });
  revalidatePath("/products");
  redirect(`/products/${product.id}`);
}

export async function updateProductAction(id: string, _: ActionState, formData: FormData): Promise<ActionState> {
  await requireAnyModule("products", "design-studio");
  const parsed = parseProduct(formData);
  if (!parsed.success) return { error: "Formu kontrol edin.", fieldErrors: fieldErrors(parsed.error) };
  const typeError = await typeAllowed(parsed.data.productType);
  if (typeError) return { error: typeError, fieldErrors: { productType: typeError } };
  const repo = await getRepository();
  const v = parsed.data;
  const before = await repo.getProduct(id);
  if (!before) return { error: "Ürün bulunamadı." };
  // Serbest çeşit ile figür/duvar kâğıdı farklı kayıtlar kullanır; sonradan birbirine çevrilmez.
  if ((before.productType === "GENERAL") !== (v.productType === "GENERAL")) return { error: "Bu ürünün tipi değiştirilemez; yeni ürün oluşturun." };
  await repo.updateProduct(id, {
    ...v,
    repeatType: v.productType === "WALLPAPER_MURAL" ? "NONE" : (v.repeatType ?? null),
    collectionId: v.collectionId ?? null,
  });
  await audit("product.update", "product", id, { fields: Object.keys(v) });
  revalidatePath(`/products/${id}`);
  return { ok: "Kaydedildi." };
}

const statusSchema = z.object({
  status: z.enum(LIFECYCLE_STATUSES),
  etsyListingId: z.string().trim().regex(/^\d*$/, "Etsy listing ID yalnızca rakam içerir.").optional(),
  confirm: z.literal("on").optional(),
});

export async function changeStatusAction(id: string, _: ActionState, formData: FormData): Promise<ActionState> {
  await requireAnyModule("products", "design-studio");
  const parsed = statusSchema.safeParse({
    status: formData.get("status"),
    etsyListingId: formData.get("etsyListingId") ?? undefined,
    confirm: formData.get("confirm") ?? undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { status, etsyListingId, confirm } = parsed.data;
  const repo = await getRepository();
  const product = await repo.getProduct(id);
  if (!product) return { error: "Ürün bulunamadı." };

  if (status === "READY_TO_PUBLISH" && isFigureType(product.productType)) {
    const result = (await figureReadiness(repo, product)).readiness;
    if (!result.ready)
      return {
        error: "Yayına hazır koşulları karşılanmıyor.",
        details: result.checks.filter((c) => !c.passed).map((c) => (c.detail ? `${c.label}: ${c.detail}` : c.label)),
      };
  } else if (status === "READY_TO_PUBLISH" && product.productType === "GENERAL") {
    const [specs, variants] = await Promise.all([repo.list("generalSpecs", { where: { productId: id }, limit: 1 }), repo.list("generalVariants", { where: { productId: id } })]);
    const result = checkGeneralReadiness(specs[0] ?? null, variants);
    if (!result.ready)
      return {
        error: "Yayına hazır koşulları karşılanmıyor.",
        details: result.checks.filter((c) => !c.passed).map((c) => (c.detail ? `${c.label}: ${c.detail}` : c.label)),
      };
  } else if (status === "READY_TO_PUBLISH") {
    const [variants, materials, sizes, artwork, mockups, listings] = await Promise.all([
      repo.listVariants(id),
      repo.listMaterials(),
      repo.listSizes(),
      repo.listArtwork(id),
      repo.list("mockupAssets", { where: { productId: id, status: "APPROVED" }, limit: 100 }),
      repo.list("etsyListings", { where: { productId: id }, limit: 1 }),
    ]);
    const approvedListing = listings[0]
      ? (await repo.list("listingVersions", { where: { listingId: listings[0].id, status: "APPROVED" }, limit: 50 })).find((v) => v.designVersion === product.designVersion)
      : undefined;
    const usedMaterials = materials.filter((m) => variants.some((v) => v.materialId === m.id));
    const usedSizes = sizes.filter((s) => variants.some((v) => v.sizeId === s.id));
    const result = checkReadyToPublish({
      artworkVerified: artwork.some((a) => a.stage === "PRINT_APPROVED"),
      productTypeVerified: true,
      sizes: usedSizes,
      materials: usedMaterials,
      // Güncel tasarım versiyonu için görsel kontrolden geçmiş 4:3 hero mockup şart
      requiredMockupsChecked: mockups.some((m) => m.role === "HERO" && m.format === "LANDSCAPE_4_3" && m.designVersion === product.designVersion),
      // Güncel tasarım versiyonu için Listing Studio'da onaylanmış (doğrulamadan geçmiş) ilan sürümü şart
      seoValidated: Boolean(approvedListing),
      variantsValidated: variants.length > 0 && variants.every((v) => v.price !== null && v.productionCost !== null),
      pricingChecked: product.status === "PRICING_VALIDATED",
      unverifiedClaims: [],
    });
    if (!result.ready)
      return {
        error: "Yayına hazır koşulları karşılanmıyor.",
        details: result.checks.filter((c) => !c.passed).map((c) => (c.detail ? `${c.label}: ${c.detail}` : c.label)),
      };
  }

  if (requiresUserApproval(status)) {
    if (!confirm) return { error: "Bu geçiş için onay kutusunu işaretleyin." };
    if (status === "PUBLISHED" && !etsyListingId) {
      // Yalnızca Shopify gibi başka bir kanalda satılan ürün: o kanalda teyitli yayın kaydı yeterlidir.
      const live = await repo.list("channelListings", { where: { productId: id, state: "LIVE" }, limit: 1 }).catch(() => []);
      if (live.length === 0)
        return { error: "Etsy API bağlı değil; sistem yayın yapamaz. Etsy'de manuel yayımladığınız ilanın ID'sini girin ya da Kanallar sekmesinde ürünün yayında olduğu kanalı kaydedin." };
    }
  }

  await repo.updateProduct(id, { status, ...(etsyListingId ? { etsyListingId } : {}) });
  await audit("product.status", "product", id, { from: product.status, to: status, etsyListingId: etsyListingId || undefined, userConfirmed: Boolean(confirm) });
  revalidatePath(`/products/${id}`);
  return { ok: "Durum güncellendi." };
}

const money = z
  .union([z.literal(""), z.coerce.number().min(0, "Negatif olamaz.")])
  .transform((v) => (v === "" ? null : v));

const variantSchema = z.object({
  materialId: z.string().min(1, "Malzeme seçin."),
  sizeId: z.string().min(1, "Ölçü seçin."),
  productionCost: money,
  shippingCost: money,
  price: money,
  costSource: z.string().trim().max(200).optional(),
});

export async function saveVariantAction(productId: string, _: ActionState, formData: FormData): Promise<ActionState> {
  await requireAnyModule("products", "design-studio");
  const parsed = variantSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  const repo = await getRepository();
  const variantId = (formData.get("variantId") as string) || undefined;
  try {
    const saved = await repo.saveVariant({
      id: variantId,
      productId,
      materialId: v.materialId,
      sizeId: v.sizeId,
      productionCost: v.productionCost,
      shippingCost: v.shippingCost,
      price: v.price,
      currency: "USD",
      costSource: v.costSource || null,
      costVerifiedAt: v.costSource ? new Date().toISOString() : null,
      active: true,
    });
    await audit(variantId ? "variant.update" : "variant.create", "variant", saved.id, { productId });
  } catch (e) {
    return { error: (e as Error).message };
  }
  revalidatePath(`/products/${productId}`);
  return { ok: "Varyasyon kaydedildi." };
}

export async function deleteVariantAction(productId: string, variantId: string) {
  await requireAnyModule("products", "design-studio");
  const repo = await getRepository();
  await repo.deleteVariant(variantId);
  await audit("variant.delete", "variant", variantId, { productId });
  revalidatePath(`/products/${productId}`);
}

const ALLOWED_MIME = new Set(["image/png", "image/jpeg", "image/tiff", "image/webp"]);
const MAX_BYTES = 200 * 1024 * 1024;

/**
 * Orijinal artwork yükleme. Dosya değiştirilmeden saklanır; SHA-256 hash'i ve
 * piksel boyutları kaydedilir. Aynı ürüne aynı hash tekrar yüklenmez.
 */
export async function uploadArtworkAction(productId: string, _: ActionState, formData: FormData): Promise<ActionState> {
  await requireAnyModule("products", "design-studio");
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Bir dosya seçin." };
  if (!ALLOWED_MIME.has(file.type)) return { error: "Yalnızca PNG, JPEG, TIFF veya WEBP yüklenebilir." };
  if (file.size > MAX_BYTES) return { error: "Dosya 200 MB sınırını aşıyor." };

  const repo = await getRepository();
  const product = await repo.getProduct(productId);
  if (!product) return { error: "Ürün bulunamadı." };

  const data = Buffer.from(await file.arrayBuffer());
  let meta: Metadata;
  try {
    meta = await sharp(data, { limitInputPixels: 2_000_000_000 }).metadata();
  } catch {
    return { error: "Görsel okunamadı; dosya bozuk olabilir." };
  }

  const existing = await repo.listArtwork(productId);
  const { sha256 } = await import("@/lib/storage");
  const hash = sha256(data);
  if (existing.some((a) => a.sha256 === hash)) return { error: "Bu dosya bu ürüne zaten yüklenmiş (aynı SHA-256)." };

  const storage = await getStorage();
  const stored = await storage.put(`${productId}/v${product.designVersion}/original`, file.name, data, file.type);
  const asset = await repo.createArtwork({
    productId,
    designVersion: product.designVersion,
    stage: "ORIGINAL",
    fileName: file.name,
    storagePath: stored.storagePath,
    mimeType: file.type,
    bytes: stored.bytes,
    sha256: stored.sha256,
    widthPx: meta.width ?? null,
    heightPx: meta.height ?? null,
    parentAssetId: null,
  });
  await audit("artwork.upload", "artwork", asset.id, { productId, sha256: asset.sha256, widthPx: asset.widthPx, heightPx: asset.heightPx, colorSpace: meta.space, icc: Boolean(meta.icc) });
  // Tasarım versiyonu artık bir görsele sahip
  const [dv] = await repo.list("designVersions", { where: { productId, version: product.designVersion }, limit: 1 });
  if (dv && (dv.status === "DRAFT" || dv.status === "PROMPT_READY")) await repo.update("designVersions", dv.id, { status: "GENERATED" });
  if (product.status === "DESIGN_PENDING") await repo.updateProduct(productId, { status: "DESIGN_GENERATED" });
  revalidatePath(`/products/${productId}`);
  revalidatePath(`/design-studio/${productId}`);
  return { ok: `Yüklendi: ${asset.widthPx}×${asset.heightPx} px, SHA-256 ${asset.sha256.slice(0, 12)}…` };
}
