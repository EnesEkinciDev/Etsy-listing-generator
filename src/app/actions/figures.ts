"use server";
import { requireAnyModule } from "@/lib/auth/access";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit, getRepository } from "@/lib/data";
import { getActiveShop } from "@/lib/data/shops";
import { FIGURE_FINISHES, FIGURE_KINDS, PRINT_MATERIALS, figureSettingsOf } from "@/lib/domain/figures";
import { isFigureType } from "@/lib/domain/shops";
import { checkbox, firstIssue, formObject, optDate, optNumber, optText, zodFieldErrors } from "@/lib/forms";
import { extractJsonObject } from "@/lib/ai/providers";
import { generateText } from "@/lib/ai/text";
import { buildFigureListingPrompt, parseFigureAiListing, type FigureAiResult } from "@/lib/domain/figure-listing-ai";
import { getListingInstructions } from "@/lib/services/ai-prompts";
import { figureReadiness } from "@/lib/services/figures";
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
  await requireAnyModule("products", "settings");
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
  kind: z.enum(FIGURE_KINDS, "Figür çeşidi seçin."),
  characterName: optText(120),
  franchise: optText(120),
  shopSection: optText(80),
  designerName: optText(120),
  matureContent: checkbox,
  requiresAssembly: checkbox,
  partCount: optNumber({ min: 1, max: 200, int: true, label: "Parça sayısı" }),
  finishes: z.preprocess((v) => (Array.isArray(v) ? v : v ? [v] : []), z.array(z.enum(FIGURE_FINISHES)).min(1, "En az bir bitiş seçin.")),
});

/** Lisans/IP bilgisi istenmez (Enes, 4 Ara 2026); şemadaki sütunlar nötr varsayılanla doldurulur. */
const NEUTRAL_RIGHTS = {
  designOrigin: "UNKNOWN",
  licenseName: null,
  licenseUrl: null,
  licenseVerification: "UNVERIFIED",
  licenseVerifiedAt: null,
  ipCategory: "UNKNOWN",
  ipHolder: null,
  photoKind: "NONE",
  riskAcknowledgedAt: null,
  riskAcknowledgedBy: null,
  riskNote: null,
} as const;

export async function saveFigureSpecAction(productId: string, _: ActionState, formData: FormData): Promise<ActionState> {
  await requireAnyModule("products", "settings");
  const ctx = await requireFigureProduct(productId);
  if (ctx.error !== null) return { error: ctx.error };
  const parsed = specSchema.safeParse(formObject(formData));
  if (!parsed.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(parsed.error) };
  const v = parsed.data;

  const { repo } = ctx;
  const [existing] = await repo.list("figureSpecs", { where: { productId }, limit: 1 });
  try {
    if (existing) await repo.update("figureSpecs", existing.id, v);
    else await repo.insert("figureSpecs", [{ ...NEUTRAL_RIGHTS, ...v, productId }]);
  } catch (e) {
    return { error: (e as Error).message };
  }
  await audit(existing ? "figure.spec.update" : "figure.spec.create", "product", productId, {
    kind: v.kind,
    characterName: v.characterName,
    finishes: v.finishes,
  });
  revalidatePath(`/products/${productId}`);
  return { ok: "Kaydedildi." };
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
  await requireAnyModule("products", "settings");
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

/** Mağazadaki her etkin boyu, ürünün sunduğu bitişlerle ekler; fiyat ve maliyet Fiyat & maliyet tablosundan gelir. */
export async function addAllFigureVariantsAction(productId: string, _: ActionState): Promise<ActionState> {
  void _;
  await requireAnyModule("products", "settings");
  const ctx = await requireFigureProduct(productId);
  if (ctx.error !== null) return { error: ctx.error };
  const { repo } = ctx;
  const [sizes, existing, [spec]] = await Promise.all([
    repo.listSizes(),
    repo.list("figureVariants", { where: { productId }, limit: 1000 }),
    repo.list("figureSpecs", { where: { productId }, limit: 1 }),
  ]);
  const have = new Set(existing.map((v) => `${v.sizeId}|${v.finish}`));
  const finishes = spec?.finishes.length ? spec.finishes : FIGURE_FINISHES;
  const rows = sizes
    .filter((s) => s.kind === "FIGURE_HEIGHT" && s.active)
    .flatMap((s) => finishes.filter((f) => !have.has(`${s.id}|${f}`)).map((finish) => ({ ...EMPTY_VARIANT, productId, sizeId: s.id, finish })));
  if (rows.length === 0) return { ok: "Bütün boylar zaten ekli." };
  try {
    await repo.insert("figureVariants", rows);
  } catch (e) {
    return { error: (e as Error).message };
  }
  await audit("figure.variant.add_all", "product", productId, { count: rows.length });
  revalidatePath(`/products/${productId}`);
  return { ok: `${rows.length} varyasyon eklendi.` };
}

const EMPTY_VARIANT = {
  printMaterial: null,
  materialQty: null,
  printHours: null,
  prepHours: null,
  paintHours: null,
  extraCost: null,
  packagingCost: null,
  shippingCost: null,
  shippingCharged: null,
  price: null,
  currency: "USD",
  costSource: null,
  costVerifiedAt: null,
  active: true,
};

const variantPriceSchema = z.object({ price: money("Fiyat"), shippingCost: money("Ödenen kargo"), shippingCharged: money("Alınan kargo") });

/** Ürünün Fiyat sekmesi: varyasyon başına ürüne özel fiyat ve kargo. Boş alan tablodaki değere döner. */
export async function saveVariantPricesAction(productId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("products", "settings");
  const ctx = await requireFigureProduct(productId);
  if (ctx.error !== null) return { error: ctx.error };
  const variants = await ctx.repo.list("figureVariants", { where: { productId }, limit: 1000 });
  const changes = [];
  for (const v of variants) {
    if (!fd.has(`price:${v.id}`)) continue;
    const p = variantPriceSchema.safeParse({ price: fd.get(`price:${v.id}`), shippingCost: fd.get(`shippingCost:${v.id}`), shippingCharged: fd.get(`shippingCharged:${v.id}`) });
    if (!p.success) return { error: p.error.issues[0].message };
    if (p.data.price !== v.price || p.data.shippingCost !== v.shippingCost || p.data.shippingCharged !== v.shippingCharged) changes.push({ id: v.id, data: p.data });
  }
  if (changes.length === 0) return { ok: "Değişiklik yok." };
  try {
    for (const c of changes) await ctx.repo.update("figureVariants", c.id, c.data);
  } catch (e) {
    return { error: (e as Error).message };
  }
  await audit("figure.variant.prices", "product", productId, { changes });
  revalidatePath(`/products/${productId}`);
  return { ok: `${changes.length} varyasyonun fiyatı kaydedildi.` };
}

export async function deleteFigureVariantAction(productId: string, variantId: string) {
  await requireAnyModule("products", "settings");
  const ctx = await requireFigureProduct(productId);
  if (ctx.error !== null) return;
  const v = await ctx.repo.get("figureVariants", variantId);
  if (!v || v.productId !== productId) return;
  await ctx.repo.remove("figureVariants", variantId);
  await audit("figure.variant.delete", "product", productId, { variantId });
  revalidatePath(`/products/${productId}`);
}

// ───────────────────────────── AI ile ilan ─────────────────────────────

/**
 * Figür ilanını AI ile oluşturur (başlık, 13 etiket, açıklama girişi). Talimat
 * AI promptları sayfası'ndan gelir; kilitli kurallar (fiziksel ürün, marka,
 * doğrulanmamış iddia) her zaman eklenir. Sağlayıcılara yalnızca ürün bilgisi gider.
 */
export async function generateFigureListingWithAiAction(productId: string): Promise<ActionState> {
  await requireAnyModule("products", "listings");
  if (!z.string().min(1).max(100).safeParse(productId).success) return { error: "Geçersiz ürün." };
  const shopErr = await requireFigureShop();
  if (shopErr) return { error: shopErr };
  const r = await requireFigureProduct(productId);
  if (r.error !== null) return { error: r.error };
  const { repo, product } = r;
  const data = await figureReadiness(repo, product);
  if (!data.listingContext || !data.templateListing) return { error: "Önce Figür bilgisi sekmesinde karakter adını kaydedin." };
  const ctx = data.listingContext;
  const draft = data.templateListing;
  const instructions = await getListingInstructions(repo, "FIGURE_3D");
  const prompt = buildFigureListingPrompt(ctx, draft, instructions);
  let parsed: FigureAiResult | null = null;
  const result = await generateText({ ...prompt, maxTokens: 4000, json: true }, (text) => {
    try {
      parsed = parseFigureAiListing(extractJsonObject(text), ctx, draft);
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  });
  if (!result.ok) {
    if ("noProvider" in result) return { error: "AI metin sağlayıcısı anahtarı girilmedi. Ayarlar → Entegrasyonlar'dan Google Gemini (ücretsiz) veya başka bir sağlayıcı ekleyin." };
    await audit("figure.listing_ai_failed", "product", productId, { attempts: result.attempts.map((a) => ({ provider: a.provider, model: a.model, error: a.error })) });
    return { error: "Hiçbir AI sağlayıcısı yanıt veremedi.", details: result.attempts.map((a) => `${a.provider} (${a.model}): ${a.error}`) };
  }
  const ai = parsed! as FigureAiResult;
  const skipped = result.attempts.filter((a) => !a.ok).map((a) => `Atlanan sağlayıcı: ${a.provider}: ${a.error}`);
  const row = { productId, title: ai.title, tags: ai.tags, intro: ai.intro, provider: result.provider, model: result.model.slice(0, 120), notes: [...ai.notes, ...skipped] };
  try {
    if (data.ai) await repo.update("figureListingAi", data.ai.id, row);
    else await repo.insert("figureListingAi", [row]);
  } catch (e) {
    const msg = (e as Error).message;
    return { error: /figure_listing_ai|does not exist|schema cache/.test(msg) ? "AI ilanı kaydedilemedi: veritabanı güncellemesi (20261212000001) henüz uygulanmamış." : `Kaydedilemedi: ${msg}` };
  }
  await audit("figure.listing_ai", "product", productId, { provider: result.provider, model: result.model, notes: ai.notes.length, skipped: skipped.length });
  revalidatePath(`/products/${productId}`);
  return { ok: `İlan ${result.provider} ile oluşturuldu. Başlık, etiketler ve giriş paragrafı AI; diğer bölümler kayıtlı veriden.` };
}

/** AI ilanını kaldırır; şablon taslağına döner. */
export async function clearFigureListingAiAction(productId: string): Promise<void> {
  await requireAnyModule("products", "listings");
  const r = await requireFigureProduct(productId);
  if (r.error !== null) return;
  const [row] = await r.repo.list("figureListingAi", { where: { productId }, limit: 1 }).catch(() => []);
  if (!row) return;
  await r.repo.remove("figureListingAi", row.id);
  await audit("figure.listing_ai_clear", "product", productId);
  revalidatePath(`/products/${productId}`);
}
