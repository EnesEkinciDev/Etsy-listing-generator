"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { audit, getRepository } from "@/lib/data";
import { getActiveShop } from "@/lib/data/shops";
import { DESIGN_ORIGINS, FIGURE_FINISHES, IP_CATEGORIES, PHOTO_KINDS, PRINT_MATERIALS, figureSettingsOf } from "@/lib/domain/figures";
import { isFigureType } from "@/lib/domain/shops";
import { VERIFICATION_STATUSES } from "@/lib/domain/types";
import { checkbox, firstIssue, formObject, optDate, optNumber, optText, optUrl, zodFieldErrors } from "@/lib/forms";
import type { ActionState } from "./products";

async function requireFigureShop(): Promise<string | null> {
  const shop = await getActiveShop();
  return shop.businessType === "FIGURE_3D" ? null : "Bu işlem yalnızca 3D figür mağazalarında kullanılabilir.";
}

async function requireFigureProduct(productId: string) {
  const repo = await getRepository();
  const product = await repo.getProduct(productId);
  if (!product) return { repo, error: "Ürün bulunamadı." } as const;
  if (!isFigureType(product.productType)) return { repo, error: "Bu ürün bir figür ürünü değil." } as const;
  return { repo, product, error: null } as const;
}

// ───────────────────────────── Atölye oranları ─────────────────────────────

const settingsSchema = z.object({
  resinCostPerMl: optNumber({ min: 0, max: 10, label: "Reçine $/ml" }),
  plaCostPerGram: optNumber({ min: 0, max: 10, label: "PLA $/g" }),
  machineCostPerHour: optNumber({ min: 0, max: 100, label: "Makine $/saat" }),
  prepLaborPerHour: optNumber({ min: 0, max: 500, label: "Hazırlık işçiliği $/saat" }),
  paintLaborPerHour: optNumber({ min: 0, max: 500, label: "Boyama işçiliği $/saat" }),
  failureAllowancePct: optNumber({ min: 0, max: 100, label: "Başarısız baskı payı %" }),
  resinMaxHeightIn: optNumber({ min: 1, max: 100, label: "Reçine üst sınırı (in)" }),
  activeSalePct: optNumber({ min: 0, max: 90, label: "Aktif indirim %" }),
  saleStartedOn: optDate,
});

export async function saveFigureSettingsAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const notFigure = await requireFigureShop();
  if (notFigure) return { error: notFigure };
  const parsed = settingsSchema.safeParse(formObject(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error), fieldErrors: zodFieldErrors(parsed.error) };
  const v = parsed.data;
  if (!v.activeSalePct) v.saleStartedOn = null;
  const repo = await getRepository();
  const brand = await repo.getBrandSettings();
  await repo.updateBrandSettings({ ...brand, figureSettings: { ...figureSettingsOf(brand), ...v } });
  await audit("settings.figures", "brand_settings", null, { fields: Object.keys(v) });
  revalidatePath("/settings/figures");
  revalidatePath("/products", "layout");
  return { ok: "Atölye oranları kaydedildi." };
}

// ───────────────────────────── Figür kimliği ─────────────────────────────

const specSchema = z.object({
  characterName: optText(120),
  franchise: optText(120),
  shopSection: optText(80),
  designOrigin: z.enum(DESIGN_ORIGINS),
  designerName: optText(120),
  licenseName: optText(120),
  licenseUrl: optUrl,
  licenseVerification: z.enum(VERIFICATION_STATUSES),
  ipCategory: z.enum(IP_CATEGORIES),
  ipHolder: optText(120),
  photoKind: z.enum(PHOTO_KINDS),
  matureContent: checkbox,
  requiresAssembly: checkbox,
  partCount: optNumber({ min: 1, max: 200, int: true, label: "Parça sayısı" }),
  finishes: z.preprocess((v) => (Array.isArray(v) ? v : v ? [v] : []), z.array(z.enum(FIGURE_FINISHES)).min(1, "En az bir bitiş seçin.")),
});

export async function saveFigureSpecAction(productId: string, _: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireFigureProduct(productId);
  if (ctx.error !== null) return { error: ctx.error };
  const parsed = specSchema.safeParse(formObject(formData));
  if (!parsed.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(parsed.error) };
  const v = parsed.data;
  if (v.licenseVerification === "VERIFIED" && !v.licenseUrl)
    return { error: "Lisansı doğrulandı olarak işaretlemek için lisans bağlantısı girin.", fieldErrors: { licenseUrl: "Lisans bağlantısı gerekli." } };

  const { repo } = ctx;
  const [existing] = await repo.list("figureSpecs", { where: { productId }, limit: 1 });
  // Lisans ilk kez doğrulandığında tarih atanır; doğrulama kaldırılırsa tarih silinir.
  const licenseVerifiedAt =
    v.licenseVerification === "VERIFIED" ? (existing?.licenseVerification === "VERIFIED" ? existing.licenseVerifiedAt : new Date().toISOString()) : null;
  // Riskli alanlar değişirse önceki risk kabulü geçersiz olur.
  const riskFieldsChanged =
    existing &&
    (existing.designOrigin !== v.designOrigin || existing.ipCategory !== v.ipCategory || existing.photoKind !== v.photoKind);
  const data = {
    ...v,
    requiresAssembly: v.requiresAssembly,
    licenseVerifiedAt,
    ...(riskFieldsChanged ? { riskAcknowledgedAt: null, riskAcknowledgedBy: null, riskNote: null } : {}),
  };
  try {
    if (existing) await repo.update("figureSpecs", existing.id, data);
    else
      await repo.insert("figureSpecs", [
        { ...data, productId, riskAcknowledgedAt: null, riskAcknowledgedBy: null, riskNote: null },
      ]);
  } catch (e) {
    return { error: (e as Error).message };
  }
  await audit(existing ? "figure.spec.update" : "figure.spec.create", "product", productId, {
    designOrigin: v.designOrigin,
    ipCategory: v.ipCategory,
    licenseVerification: v.licenseVerification,
    riskAckReset: Boolean(riskFieldsChanged && existing?.riskAcknowledgedAt),
  });
  revalidatePath(`/products/${productId}`);
  return { ok: riskFieldsChanged && existing?.riskAcknowledgedAt ? "Kaydedildi. Riskli alanlar değiştiği için önceki risk kabulü sıfırlandı." : "Kaydedildi." };
}

const ackSchema = z.object({
  confirm: z.literal("on", { error: "Onay kutusunu işaretleyin." }),
  riskNote: z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().min(10, "Kısa bir gerekçe yazın (en az 10 karakter).").max(1000)),
});

/** Engelleyici uygunluk riskini kullanıcı adına kayıt altına alır (silinemez denetim kaydı). */
export async function acknowledgeFigureRiskAction(productId: string, _: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  const ctx = await requireFigureProduct(productId);
  if (ctx.error !== null) return { error: ctx.error };
  const parsed = ackSchema.safeParse(formObject(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const [spec] = await ctx.repo.list("figureSpecs", { where: { productId }, limit: 1 });
  if (!spec) return { error: "Önce figür kimliğini kaydedin." };
  await ctx.repo.update("figureSpecs", spec.id, { riskAcknowledgedAt: new Date().toISOString(), riskAcknowledgedBy: user.label, riskNote: parsed.data.riskNote });
  await audit("figure.risk.acknowledge", "product", productId, { note: parsed.data.riskNote, designOrigin: spec.designOrigin, ipCategory: spec.ipCategory, photoKind: spec.photoKind });
  revalidatePath(`/products/${productId}`);
  return { ok: "Risk kabulü kaydedildi." };
}

export async function revokeFigureRiskAction(productId: string) {
  const ctx = await requireFigureProduct(productId);
  if (ctx.error !== null) return;
  const [spec] = await ctx.repo.list("figureSpecs", { where: { productId }, limit: 1 });
  if (!spec) return;
  await ctx.repo.update("figureSpecs", spec.id, { riskAcknowledgedAt: null, riskAcknowledgedBy: null, riskNote: null });
  await audit("figure.risk.revoke", "product", productId, {});
  revalidatePath(`/products/${productId}`);
}

// ───────────────────────────── Varyasyonlar ─────────────────────────────

const money = (label: string) => optNumber({ min: 0, max: 100_000, label });
const hours = (label: string) => optNumber({ min: 0, max: 1000, label });

const variantSchema = z
  .object({
    sizeId: z.string().min(1, "Boy seçin."),
    finish: z.enum(FIGURE_FINISHES),
    printMaterial: z.preprocess((v) => (v === "" ? null : v), z.enum(PRINT_MATERIALS).nullable()),
    materialQty: optNumber({ min: 0, max: 100_000, label: "Malzeme miktarı" }),
    printHours: hours("Baskı süresi"),
    prepHours: hours("Hazırlık süresi"),
    paintHours: hours("Boyama süresi"),
    extraCost: money("Ek maliyet"),
    packagingCost: money("Ambalaj"),
    shippingCost: money("Kargo maliyeti"),
    shippingCharged: money("Alıcıdan alınan kargo"),
    price: money("Fiyat"),
    costSource: optText(200),
  })
  .superRefine((v, ctx) => {
    if (v.finish === "UNPAINTED" && v.paintHours)
      ctx.addIssue({ code: "custom", path: ["paintHours"], message: "Boyasız varyasyonda boyama süresi olmaz." });
  });

export async function saveFigureVariantAction(productId: string, _: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireFigureProduct(productId);
  if (ctx.error !== null) return { error: ctx.error };
  const parsed = variantSchema.safeParse(formObject(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error), fieldErrors: zodFieldErrors(parsed.error) };
  const v = parsed.data;
  const sizes = await ctx.repo.listSizes();
  if (!sizes.some((s) => s.id === v.sizeId && s.kind === "FIGURE_HEIGHT")) return { error: "Geçersiz boy." };
  const variantId = (formData.get("variantId") as string) || undefined;
  const data = {
    ...v,
    paintHours: v.finish === "UNPAINTED" ? null : v.paintHours,
    currency: "USD",
    costVerifiedAt: v.costSource ? new Date().toISOString() : null,
    active: true,
  };
  try {
    const saved = variantId
      ? await ctx.repo.update("figureVariants", variantId, data)
      : (await ctx.repo.insert("figureVariants", [{ ...data, productId }]))[0];
    await audit(variantId ? "figure.variant.update" : "figure.variant.create", "product", productId, { variantId: saved.id, sizeId: v.sizeId, finish: v.finish });
  } catch (e) {
    const msg = (e as Error).message;
    return { error: /benzersiz|duplicate|unique/i.test(msg) ? "Bu boy × bitiş varyasyonu zaten var." : msg };
  }
  revalidatePath(`/products/${productId}`);
  return { ok: "Varyasyon kaydedildi." };
}

export async function deleteFigureVariantAction(productId: string, variantId: string) {
  const ctx = await requireFigureProduct(productId);
  if (ctx.error !== null) return;
  const v = await ctx.repo.get("figureVariants", variantId);
  if (!v || v.productId !== productId) return;
  await ctx.repo.remove("figureVariants", variantId);
  await audit("figure.variant.delete", "product", productId, { variantId });
  revalidatePath(`/products/${productId}`);
}
