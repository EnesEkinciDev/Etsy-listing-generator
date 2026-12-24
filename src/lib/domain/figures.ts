/**
 * 3D baskı figür ürün hattı (MinorDeitiesUS): maliyet, fiyat, Etsy uygunluğu ve
 * ilan taslağı. Saf iş mantığı; UI/DB bağımsız.
 *
 * Kurallar:
 * - Eksik girdi 0 sayılmaz: bir oran veya süre eksikse birim maliyet `null` olur
 *   ve hangi girdinin eksik olduğu söylenir.
 * - Lisans / fikri mülkiyet bilgisi istenmez ve yayına hazırlığı engellemez
 *   (Enes, 4 Ara 2026). Figür hattı yalnızca ilan, fiyat ve rakip araştırmasını
 *   destekler. Eski şemadaki lisans/IP sütunları dokunulmadan durur.
 */
import { validateTags, validateTitle } from "./etsy-validation";
import { recommendPrice, type PriceRecommendation, type RecommendationOptions } from "./pricing";
import { materialForHeightCm, playbookForShop } from "./figure-playbook";
import { findUnverifiedClaims } from "./readiness";
import type { FeeSchedule, Product, VerificationStatus } from "./types";

// ───────────────────────────── Tipler ─────────────────────────────

export const FIGURE_FINISHES = ["UNPAINTED", "PAINTED"] as const;
export type FigureFinish = (typeof FIGURE_FINISHES)[number];
export const FINISH_LABELS: Record<FigureFinish, string> = { UNPAINTED: "Boyasız", PAINTED: "Boyalı (el boyaması)" };
export const FINISH_LABELS_EN: Record<FigureFinish, string> = { UNPAINTED: "Unpainted", PAINTED: "Painted" };

/** Figür çeşidi: hepsi aynı boy, maliyet ve ilan akışını kullanır; ilandaki ürün adını belirler. */
export const FIGURE_KINDS = ["FIGURE", "BUST", "DIORAMA", "MINIATURE", "CHIBI"] as const;
export type FigureKind = (typeof FIGURE_KINDS)[number];
export const FIGURE_KIND_LABELS: Record<FigureKind, string> = { FIGURE: "Tam figür / heykel", BUST: "Büst", DIORAMA: "Diorama (sahneli figür)", MINIATURE: "Minyatür", CHIBI: "Chibi figür" };
/** Müşterinin gördüğü ürün adı ("Apollo Bust"). */
export const FIGURE_KIND_EN: Record<FigureKind, string> = { FIGURE: "Figure", BUST: "Bust", DIORAMA: "Diorama", MINIATURE: "Miniature", CHIBI: "Chibi Figure" };
export const figureKindOf = (spec: { kind?: FigureKind | null } | null): FigureKind => spec?.kind ?? "FIGURE";

export const PRINT_MATERIALS = ["RESIN", "PLA", "MIXED"] as const;
export type PrintMaterial = (typeof PRINT_MATERIALS)[number];
export const PRINT_MATERIAL_LABELS: Record<PrintMaterial, string> = { RESIN: "Reçine (ml)", PLA: "PLA (g)", MIXED: "Karma" };

export const DESIGN_ORIGINS = ["SELLER_ORIGINAL", "LICENSED_STL", "CUSTOMER_PROVIDED", "COMMISSIONED", "UNKNOWN"] as const;
export type DesignOrigin = (typeof DESIGN_ORIGINS)[number];
export const DESIGN_ORIGIN_LABELS: Record<DesignOrigin, string> = {
  SELLER_ORIGINAL: "Kendi tasarımımız (orijinal model)",
  LICENSED_STL: "Lisanslı STL (başka tasarımcı)",
  CUSTOMER_PROVIDED: "Müşterinin gönderdiği dosya/çizim",
  COMMISSIONED: "Bize özel ısmarlanan model",
  UNKNOWN: "Belirtilmedi",
};

export const IP_CATEGORIES = ["ORIGINAL_CHARACTER", "PUBLIC_DOMAIN", "THIRD_PARTY_IP", "LICENSED_IP", "UNKNOWN"] as const;
export type IpCategory = (typeof IP_CATEGORIES)[number];
export const IP_CATEGORY_LABELS: Record<IpCategory, string> = {
  ORIGINAL_CHARACTER: "Orijinal karakter",
  PUBLIC_DOMAIN: "Kamu malı (ör. mitoloji)",
  THIRD_PARTY_IP: "Başkasına ait karakter / marka (fan art)",
  LICENSED_IP: "Hak sahibinden lisanslı",
  UNKNOWN: "Belirtilmedi",
};

export const PHOTO_KINDS = ["REAL_PHOTO", "RENDER_ONLY", "NONE"] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];
export const PHOTO_KIND_LABELS: Record<PhotoKind, string> = {
  REAL_PHOTO: "Basılmış ürünün gerçek fotoğrafı var",
  RENDER_ONLY: "Yalnızca render / tasarımcı görseli",
  NONE: "Görsel yok",
};

export interface FigureSpec {
  id: string;
  productId: string;
  /** Eski kayıtlarda yoktur; `figureKindOf()` ile okunur. */
  kind?: FigureKind;
  characterName: string | null;
  franchise: string | null;
  shopSection: string | null;
  designOrigin: DesignOrigin;
  designerName: string | null;
  licenseName: string | null;
  licenseUrl: string | null;
  licenseVerification: VerificationStatus;
  licenseVerifiedAt: string | null;
  ipCategory: IpCategory;
  ipHolder: string | null;
  photoKind: PhotoKind;
  matureContent: boolean;
  requiresAssembly: boolean | null;
  partCount: number | null;
  finishes: FigureFinish[];
  riskAcknowledgedAt: string | null;
  riskAcknowledgedBy: string | null;
  riskNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FigureVariant {
  id: string;
  productId: string;
  sizeId: string;
  finish: FigureFinish;
  printMaterial: PrintMaterial | null;
  /** Reçinede ml, PLA'da gram. */
  materialQty: number | null;
  printHours: number | null;
  /** Destek sökme, zımpara, kürleme, montaj. */
  prepHours: number | null;
  paintHours: number | null;
  /** Mıknatıs, taban, boya sarf vb. (boşsa yok kabul edilir). */
  extraCost: number | null;
  packagingCost: number | null;
  /** Satıcının ödediği gerçek kargo etiketi maliyeti. */
  shippingCost: number | null;
  /** Alıcıdan alınan kargo ücreti (ücretsiz kargoda 0). */
  shippingCharged: number | null;
  /** Normal satış fiyatı (indirim öncesi). */
  price: number | null;
  currency: string;
  costSource: string | null;
  costVerifiedAt: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Atölye oranları. Hepsi boş başlar (bilinmiyor); kullanıcı girer. */
export interface FigureShopSettings {
  resinCostPerMl: number | null;
  plaCostPerGram: number | null;
  /** Yazıcı amortismanı + elektrik + bakım, saat başı. */
  machineCostPerHour: number | null;
  prepLaborPerHour: number | null;
  paintLaborPerHour: number | null;
  /** Başarısız baskı / yeniden basım payı, malzeme + makine maliyetine yüzde. */
  failureAllowancePct: number | null;
  /** Bu boya kadar reçine, üstü PLA (ilan metni: 40 cm ≈ 15.75 in). */
  resinMaxHeightIn: number | null;
  /** Şu an mağazada uygulanan indirim (0–90). Yoksa null. */
  activeSalePct: number | null;
  /** İndirimin başladığı gün (YYYY-MM-DD). Kalıcı indirim uyarısı için. */
  saleStartedOn: string | null;
  /** İlan kural seti sürümü (ör. "panel-2.0"). null: en güncel sürüm. */
  playbookVersion?: string | null;
}

export const DEFAULT_FIGURE_SETTINGS: FigureShopSettings = {
  resinCostPerMl: null,
  plaCostPerGram: null,
  machineCostPerHour: null,
  prepLaborPerHour: null,
  paintLaborPerHour: null,
  failureAllowancePct: null,
  resinMaxHeightIn: 15.75,
  activeSalePct: null,
  saleStartedOn: null,
  playbookVersion: null,
};

export function figureSettingsOf(s: { figureSettings?: FigureShopSettings }): FigureShopSettings {
  return { ...DEFAULT_FIGURE_SETTINGS, ...(s.figureSettings ?? {}) };
}

// ───────────────────────────── Maliyet ─────────────────────────────

export interface CostLine {
  key: "material" | "machine" | "prep" | "paint" | "failure" | "extra" | "packaging";
  label: string;
  amount: number | null;
}

export interface FigureUnitCost {
  lines: CostLine[];
  /** Tüm girdiler biliniyorsa toplam; aksi halde null. */
  total: number | null;
  missing: string[];
  notes: string[];
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const mul = (a: number | null, b: number | null) => (a === null || b === null ? null : a * b);

/** Boy ve mağaza kuralına göre beklenen baskı malzemesi. Kural yoksa null. */
export function expectedMaterial(heightIn: number | null, s: FigureShopSettings): PrintMaterial | null {
  if (heightIn === null || s.resinMaxHeightIn === null) return null;
  return heightIn <= s.resinMaxHeightIn ? "RESIN" : "PLA";
}

export function computeFigureUnitCost(
  v: Pick<FigureVariant, "finish" | "printMaterial" | "materialQty" | "printHours" | "prepHours" | "paintHours" | "extraCost" | "packagingCost">,
  s: FigureShopSettings,
  heightIn: number | null = null,
): FigureUnitCost {
  const missing: string[] = [];
  const notes: string[] = [];
  const need = (val: number | null, label: string) => {
    if (val === null) missing.push(label);
    return val;
  };

  let material: number | null = null;
  if (v.printMaterial === null) missing.push("Baskı malzemesi");
  else if (v.printMaterial === "MIXED") missing.push("Karma malzeme için ayrı oran yok: malzemeyi reçine veya PLA olarak bölün");
  else {
    const rate = v.printMaterial === "RESIN" ? need(s.resinCostPerMl, "Reçine $/ml oranı (Ayarlar)") : need(s.plaCostPerGram, "PLA $/g oranı (Ayarlar)");
    material = mul(need(v.materialQty, v.printMaterial === "RESIN" ? "Reçine miktarı (ml)" : "PLA miktarı (g)"), rate);
  }
  const machine = mul(need(v.printHours, "Baskı süresi (saat)"), need(s.machineCostPerHour, "Makine $/saat oranı (Ayarlar)"));
  const prep = mul(need(v.prepHours, "Hazırlık süresi (saat)"), need(s.prepLaborPerHour, "Hazırlık işçiliği $/saat (Ayarlar)"));
  // Boyasız varyasyonda boya işçiliği gerçekten yoktur (bilinmeyen değil).
  const paint =
    v.finish === "UNPAINTED" ? 0 : mul(need(v.paintHours, "Boyama süresi (saat)"), need(s.paintLaborPerHour, "Boyama işçiliği $/saat (Ayarlar)"));
  const failurePct = need(s.failureAllowancePct, "Başarısız baskı payı % (Ayarlar)");
  const failure = material === null || machine === null || failurePct === null ? null : (material + machine) * (failurePct / 100);
  const extra = v.extraCost ?? 0;
  if (v.extraCost === null) notes.push("Ek maliyet girilmedi: mıknatıs, taban, boya sarfı yoksa sorun değil.");
  const packaging = need(v.packagingCost, "Ambalaj maliyeti");

  const expected = expectedMaterial(heightIn, s);
  if (expected && v.printMaterial && v.printMaterial !== "MIXED" && v.printMaterial !== expected)
    notes.push(`Mağaza kuralına göre bu boyda ${expected === "RESIN" ? "reçine" : "PLA"} beklenir; ilan metniyle tutarlı olduğundan emin olun.`);

  const lines: CostLine[] = [
    { key: "material", label: "Malzeme", amount: material },
    { key: "machine", label: "Makine süresi", amount: machine },
    { key: "prep", label: "Hazırlık / zımpara / montaj", amount: prep },
    { key: "paint", label: "Boyama işçiliği", amount: paint },
    { key: "failure", label: "Başarısız baskı payı", amount: failure },
    { key: "extra", label: "Ek malzeme", amount: extra },
    { key: "packaging", label: "Ambalaj", amount: packaging },
  ].map((l) => ({ ...l, amount: l.amount === null ? null : r2(l.amount) })) as CostLine[];

  const total = lines.some((l) => l.amount === null) ? null : r2(lines.reduce((a, l) => a + (l.amount as number), 0));
  return { lines, total, missing: [...new Set(missing)], notes };
}

// ───────────────────────────── Fiyat ─────────────────────────────

export interface FigurePricingRow {
  variantId: string;
  label: string;
  unitCost: FigureUnitCost;
  /** Alıcının ödediği ürün fiyatı (aktif indirim uygulanmış). */
  salePrice: number | null;
  status: "OK" | "MISSING_COST" | "NEGATIVE" | "BELOW_MIN_MARGIN" | "NO_PRICE";
  recommendation: PriceRecommendation | null;
}

export interface FigurePricingInput {
  variant: FigureVariant;
  label: string;
  heightIn: number | null;
  /** Önceden hesaplanmış birim maliyet (Fiyat & maliyet tablosundan). Yoksa atölye oranlarıyla hesaplanır. */
  unitCost?: FigureUnitCost;
}

/**
 * Her varyasyonu bağımsız fiyatlandırır. Mağazada aktif bir indirim varsa kârlılık,
 * alıcının gerçekten ödediği indirimli fiyat üzerinden hesaplanır. Önerilen normal
 * fiyat da aynı indirim sürerken hedef marjı koruyan fiyattır.
 */
export function priceFigureVariants(rows: FigurePricingInput[], fees: FeeSchedule, opts: RecommendationOptions, s: FigureShopSettings): FigurePricingRow[] {
  const discountPct = s.activeSalePct ? s.activeSalePct / 100 : 0;
  return rows.map(({ variant: v, label, heightIn, unitCost: known }) => {
    const unitCost = known ?? computeFigureUnitCost(v, s, heightIn);
    const salePrice = v.price === null ? null : r2(v.price * (1 - discountPct));
    if (unitCost.total === null || v.shippingCost === null || v.shippingCharged === null) {
      return { variantId: v.id, label, unitCost, salePrice, status: "MISSING_COST", recommendation: null };
    }
    const rec = recommendPrice(
      { price: v.price, productionCost: unitCost.total, shippingCost: v.shippingCost, shippingCharged: v.shippingCharged, discountPct },
      fees,
      opts,
    );
    const status: FigurePricingRow["status"] =
      v.price === null ? "NO_PRICE" : rec.negativeContribution ? "NEGATIVE" : rec.belowMinimumMargin ? "BELOW_MIN_MARGIN" : "OK";
    return { variantId: v.id, label, unitCost, salePrice, status, recommendation: rec };
  });
}

/** Etsy Seller Handbook "Understanding Truthful Advertising and Discount Practices" (Ocak 2026). */
export const DISCOUNT_GUIDANCE_URL = "https://www.etsy.com/seller-handbook/article/1450964704111";
/** Bu süreden uzun süren indirim "kalıcı indirim" uyarısı üretir (gün; muhafazakâr bir eşik, yasal sınır değil). */
export const PERPETUAL_SALE_WARN_DAYS = 30;

export function saleWarnings(s: FigureShopSettings, today = new Date()): string[] {
  const out: string[] = [];
  if (!s.activeSalePct) return out;
  if (!s.saleStartedOn) {
    out.push("Aktif indirimin başlangıç tarihi girilmedi; indirimin ne kadar sürdüğü izlenemiyor.");
    return out;
  }
  const days = Math.floor((today.getTime() - Date.parse(s.saleStartedOn)) / 86_400_000);
  if (days > PERPETUAL_SALE_WARN_DAYS)
    out.push(
      `%${s.activeSalePct} indirim ${days} gündür sürüyor. Etsy'nin rehberine göre indirim, gerçekten uygulanan normal fiyattan geçici bir düşüş olmalı; sürekli indirimde indirimli fiyat gerçek fiyat sayılabilir ve üstü çizili fiyat yanıltıcı olabilir.`,
    );
  return out;
}

// ───────────────────────────── İlan taslağı (US English) ─────────────────────────────

export interface FigureListingDraft {
  title: string;
  tags: string[];
  description: string;
  materials: string[];
  problems: string[];
}

export interface ListingContext {
  product: Pick<Product, "name" | "primaryKeyword" | "designStyle" | "processingTimeDays">;
  spec: FigureSpec;
  /** Aktif varyasyonlardan: sunulan boylar ve bitişler. */
  sizes: { label: string; heightIn: number }[];
  finishes: FigureFinish[];
  settings: FigureShopSettings;
  /** Fiziksel üretim kredisi için mağaza adı (kural seti: isimsiz sunumda “our studio”). */
  shopName?: string | null;
}

const cap = (s: string) => s.replace(/\b\p{L}/gu, (c) => c.toUpperCase());
const tagify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N} '-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Şablon tabanlı (deterministik) ilan taslağı. Yalnızca kayıtlı verilerden
 * cümle kurar; doğrulanmamış iddia (free shipping, non-toxic vb.) eklemez.
 * Üçüncü taraf markası (franchise) yalnızca lisanslıysa başlık/etikete girer.
 */
export function buildFigureListingDraft(ctx: ListingContext): FigureListingDraft {
  const { product, spec, settings } = ctx;
  const problems: string[] = [];
  const subject = spec.characterName?.trim() || product.name.trim();
  const brandAllowed = spec.ipCategory === "LICENSED_IP" && spec.franchise;
  const descriptor = product.designStyle?.trim() || null;

  const kind = figureKindOf(spec);
  const noun = FIGURE_KIND_EN[kind];
  const nounLc = noun.toLowerCase();
  const collectible = kind === "FIGURE" ? "3D Printed Collectible Statue" : "3D Printed Collectible";
  const titleParts = [
    `${cap(subject)} ${noun}`,
    descriptor ? cap(descriptor) : null,
    brandAllowed ? cap(spec.franchise!) : null,
    // Kural seti panel-1.0: iki bitiş başlıkta sayılmaz; yalnız boyalı ürün gerçekse “Hand Painted”.
    ctx.finishes.length === 1 && ctx.finishes[0] === "PAINTED" ? `Hand Painted ${collectible}` : collectible,
  ].filter(Boolean) as string[];
  let title = titleParts.join(", ");
  if ([...title].length > 140) title = titleParts.slice(0, 3).join(", ");

  const tagCandidates = [
    product.primaryKeyword,
    `${subject} ${nounLc}`,
    kind === "FIGURE" ? `${subject} statue` : `${subject} figure`,
    descriptor ? `${descriptor} ${nounLc}` : null,
    `3d printed ${nounLc}`,
    "collectible statue",
    "collector gift",
    "gaming shelf decor",
    "display figure",
    ctx.finishes.includes("UNPAINTED") ? "unpainted figure" : null,
    ctx.finishes.includes("UNPAINTED") ? "miniature painting" : null,
    ctx.finishes.includes("PAINTED") ? "hand painted statue" : null,
    brandAllowed ? `${spec.franchise} figure` : null,
    spec.shopSection ? spec.shopSection.replace(/&/g, "and") : null,
    "resin figure",
  ];
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const c of tagCandidates) {
    if (!c) continue;
    const t = tagify(c);
    if (!t || [...t].length > 20 || seen.has(t)) continue;
    seen.add(t);
    tags.push(t);
    if (tags.length === 13) break;
  }

  const sizes = [...ctx.sizes].sort((a, b) => a.heightIn - b.heightIn);
  void settings;
  const usesResin = sizes.some((x) => materialForHeightCm(x.heightIn * 2.54) === "Resin");
  const usesPla = sizes.some((x) => materialForHeightCm(x.heightIn * 2.54) === "PLA");
  const materials = [usesResin ? "Resin" : null, usesPla ? "PLA" : null, ctx.finishes.includes("PAINTED") ? "Acrylic paint" : null].filter(Boolean) as string[];

  const profile = playbookForShop(null);
  const painted = ctx.finishes.includes("PAINTED");
  const unpainted = ctx.finishes.includes("UNPAINTED");
  const [pMin, pMax] = profile.productionDays;
  const [sMin, sMax] = profile.shippingEstimateDays;
  const lines: string[] = [];
  lines.push(
    `${subject} is brought to life as a detailed physical 3D printed ${nounLc}${descriptor ? ` with a ${descriptor.toLowerCase()} look` : ""}, made to order for your display shelf.`,
  );
  lines.push("");
  lines.push("Your order includes a physical 3D-printed collectible. No digital STL file is included.");
  lines.push("");
  lines.push("✨ Product Highlights");
  lines.push(`• Character: ${subject}`);
  if (descriptor) lines.push(`• Style: ${cap(descriptor)}`);
  if (spec.shopSection) lines.push(`• Theme: ${spec.shopSection}`);
  lines.push("• Physical 3D printed collectible, made to order");
  if (ctx.finishes.length) lines.push(`• Finish options: ${ctx.finishes.map((f) => FINISH_LABELS_EN[f]).join(" / ")}`);
  if (spec.requiresAssembly) lines.push(`• Ships in ${spec.partCount ? `${spec.partCount} parts` : "several parts"} for safe transport; simple assembly may be required`);
  lines.push("");
  if (ctx.finishes.length) {
    lines.push("🎨 Painted & Unpainted Options");
    if (painted) lines.push("Painted: individually hand-painted with acrylic paints. Small variations in brushwork and tone make every piece unique.");
    if (unpainted) lines.push("Unpainted: arrives without decorative color, ready for you to paint and finish your own way.");
    lines.push("");
  }
  const resinMaxCm = profile.resinMaxHeightCm;
  const resinMaxIn = Math.round((resinMaxCm / 2.54) * 100) / 100;
  lines.push("📏 Available Sizes & Materials");
  if (sizes.length) lines.push(sizes.map((x) => (/\bcm\b/i.test(x.label) ? x.label : `${x.label} (${Math.round(x.heightIn * 2.54 * 10) / 10} cm)`)).join(" · "));
  else lines.push("Please see the size menu for the available options.");
  lines.push(`Figures up to ${resinMaxIn} in (${resinMaxCm} cm) finished height are printed in resin; taller figures are printed in PLA.`);
  lines.push("Need exact finished dimensions for a shelf or cabinet? Message us before ordering.");
  lines.push("");
  lines.push("🖌️ Craftsmanship & Production");
  lines.push(`Each figure is 3D printed${painted ? " and, for the Painted option, hand-painted" : ""} in our studio after you order.`);
  lines.push("");
  lines.push("🚚 Processing & Shipping");
  lines.push(`Production time: ${pMin}–${pMax} business days.`);
  lines.push(`Estimated shipping: ${sMin}–${sMax} business days after dispatch. See the estimated delivery date at checkout.`);
  lines.push("");
  lines.push("📌 Important Information");
  lines.push("Decorative collectible for display, not a toy. Handle thin parts with care and keep out of prolonged direct sunlight and heat.");
  lines.push("");
  lines.push("📦 Delivery Check");
  lines.push("When your package arrives, please check the box and the figure. If you notice any visible damage, message us with photos and we will help.");
  if (spec.designerName) {
    lines.push("");
    lines.push("💚 Design Credit");
    lines.push(`3D model designed by ${spec.designerName}. Physical production${painted ? " and hand-painting" : ""} by ${ctx.shopName?.trim() || "our studio"}.`);
  }
  lines.push("");
  lines.push("Questions about size, finish or parts? Send us a message.");
  const description = lines.join("\n");

  const tv = validateTitle(title);
  problems.push(...tv.problems);
  const tagv = validateTags(tags);
  if (tagv.issues.length) problems.push(`Etiket sorunları: ${tagv.issues.map((i) => `${i.tag} (${i.problem})`).join(", ")}`);
  if (tagv.unusedSlots) problems.push(`${tagv.unusedSlots} etiket hakkı boş; birincil keyword ve tasarım stili girerek doldurabilirsiniz.`);
  const claims = findUnverifiedClaims(`${title}\n${description}`, []);
  if (claims.length) problems.push(`Doğrulanmamış iddialar: ${claims.join(", ")}`);
  if (spec.franchise && !brandAllowed)
    problems.push(`“${spec.franchise}” seri/marka adı başlık ve etiketlere eklenmedi (Etsy marka kuralı); rakip araştırmasında kullanılır.`);
  if (!sizes.length) problems.push("Aktif varyasyon yok: boy listesi boş.");

  return { title, tags, description, materials, problems };
}

// ───────────────────────────── Yayına hazırlık ─────────────────────────────

export interface FigureReadinessInput {
  spec: FigureSpec | null;
  pricing: FigurePricingRow[];
  sizes: { label: string; verification: VerificationStatus }[];
  listing: FigureListingDraft | null;
}

/** READY_TO_PUBLISH geçişi için figür kontrolleri (duvar kâğıdı kontrollerinin karşılığı). */
export function checkFigureReadiness(input: FigureReadinessInput) {
  const unverifiedSizes = input.sizes.filter((s) => s.verification !== "VERIFIED").map((s) => s.label);
  const pricingProblems = input.pricing.filter((r) => r.status !== "OK").map((r) => r.label);
  const listingOk =
    input.listing !== null && validateTitle(input.listing.title).valid && validateTags(input.listing.tags).valid && input.listing.tags.length > 0;
  const checks = [
    { key: "spec", label: "Figür bilgisi (karakter, bitişler) girildi", passed: input.spec !== null },
    {
      key: "variants",
      label: "En az bir aktif varyasyon",
      passed: input.pricing.length > 0,
    },
    {
      key: "sizes",
      label: "Boylar doğrulandı",
      passed: input.sizes.length > 0 && unverifiedSizes.length === 0,
      detail: unverifiedSizes.length ? `Doğrulanmamış: ${unverifiedSizes.join(", ")}` : undefined,
    },
    {
      key: "pricing",
      label: "Her varyasyonun maliyeti biliniyor ve minimum marjı karşılıyor",
      passed: input.pricing.length > 0 && pricingProblems.length === 0,
      detail: pricingProblems.length ? `Sorunlu: ${pricingProblems.join(", ")}` : undefined,
    },
    { key: "listing", label: "İlan başlığı ve etiketleri Etsy kurallarına uygun", passed: listingOk },
  ];
  return { ready: checks.every((c) => c.passed), checks };
}
