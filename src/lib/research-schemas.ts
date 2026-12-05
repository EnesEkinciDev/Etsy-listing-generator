/**
 * Araştırma / üretim formları ve CSV satırları için doğrulama şemaları.
 * Hem Server Action'lar hem birim testleri kullanır.
 */
import { z } from "zod";
import {
  COMPETITOR_SEGMENTS,
  DATA_SOURCE_KINDS,
  KEYWORD_INTENTS,
  KEYWORD_KINDS,
  normalizePhrase,
  OPPORTUNITY_STATUSES,
  PATTERN_DENSITIES,
} from "@/lib/domain/research";
import { PRODUCT_TYPES, REPEAT_TYPES, VERIFICATION_STATUSES } from "@/lib/domain/types";
import { csvToObjects } from "@/lib/csv";
import {
  checkbox,
  enumOrNull,
  isoDate,
  list,
  optBool,
  optConfidence,
  optDate,
  optNumber,
  optText,
  optUrl,
  reqBool,
  reqText,
} from "@/lib/forms";

const market = z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim().toUpperCase() : "US"), z.string().regex(/^[A-Z]{2}$/, "Pazar 2 harfli ülke kodu olmalı (US)."));

export const dataSourceSchema = z.object({
  name: reqText("Kaynak adı", 120),
  kind: z.enum(DATA_SOURCE_KINDS, { error: "Kaynak türü seçin." }),
  accessTermsUrl: optUrl,
  termsVerified: checkbox,
  notes: optText(1000),
});

/** market_research satırı (form ve CSV ortak). */
export const evidenceSchema = z
  .object({
    sourceUrl: optUrl,
    collectedAt: isoDate("Toplama tarihi"),
    market,
    keyword: optText(200).transform((v) => (v ? normalizePhrase(v) : null)),
    category: optText(200),
    metricName: reqText("Metrik adı", 120),
    metricValue: optNumber({ label: "Metrik değeri" }),
    metricText: optText(1000),
    metricDefinition: reqText("Metrik tanımı", 500),
    isEstimate: reqBool("Gerçek/tahmin"),
    confidence: optConfidence,
  })
  .refine((v) => v.metricValue !== null || v.metricText !== null, { message: "Metrik değeri veya metin açıklaması gerekli.", path: ["metricValue"] });

export const keywordSchema = z.object({
  phrase: reqText("Anahtar kelime", 200).transform(normalizePhrase),
  market,
  cluster: optText(120),
  intent: enumOrNull(KEYWORD_INTENTS, "Niyet"),
  kind: enumOrNull(KEYWORD_KINDS, "Tür"),
});

export const keywordMetricSchema = z.object({
  provider: reqText("Sağlayıcı", 80),
  metricName: reqText("Metrik adı", 120),
  metricValue: optNumber({ label: "Metrik değeri" }),
  metricDefinition: optText(500),
  isEstimate: reqBool("Gerçek/tahmin"),
  confidence: optConfidence,
  collectedAt: isoDate("Toplama tarihi"),
  sourceUrl: optUrl,
});

/** CSV: keyword + metrik tek satırda. */
export const keywordMetricCsvSchema = keywordSchema.extend(keywordMetricSchema.shape);

export const competitorSchema = z.object({
  shopName: reqText("Mağaza adı", 120),
  shopUrl: optUrl,
  segment: enumOrNull(COMPETITOR_SEGMENTS, "Segment"),
  isBenchmark: checkbox,
  notes: optText(2000),
});

export const listingSchema = z.object({
  etsyListingId: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : null), z.string().regex(/^\d+$/, "Etsy listing ID yalnızca rakam içerir.").nullable()),
  listingUrl: optUrl,
  title: optText(300),
  category: optText(200),
  listingCreatedAt: optDate,
  designStyle: optText(200),
  mainMotif: optText(200),
  targetRoom: optText(200),
  mockupStyle: optText(200),
  dominantColors: list(),
  materialOptions: list(),
  sizeOptions: list(),
  seoKeywordClusters: list(),
});

export const snapshotSchema = z.object({
  observedAt: isoDate("Gözlem tarihi"),
  bestsellerBadge: optBool,
  reviewCount: optNumber({ min: 0, int: true, label: "Yorum sayısı" }),
  favoriteCount: optNumber({ min: 0, int: true, label: "Favori sayısı" }),
  rating: optNumber({ min: 0, max: 5, label: "Puan" }),
  estimatedSales: optNumber({ min: 0, int: true, label: "Tahmini satış" }),
  estimatedRevenue: optNumber({ min: 0, label: "Tahmini gelir" }),
  estimatesProvider: optText(80),
  samplePrice: optNumber({ min: 0, label: "Numune fiyatı" }),
  fullSizePrice: optNumber({ min: 0, label: "Tam boy fiyat" }),
  regularPrice: optNumber({ min: 0, label: "Normal fiyat" }),
  discountedPrice: optNumber({ min: 0, label: "İndirimli fiyat" }),
  shippingPrice: optNumber({ min: 0, label: "Kargo" }),
  currency: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim().toUpperCase() : "USD"), z.string().regex(/^[A-Z]{3}$/, "Para birimi 3 harfli olmalı.")),
  imageUrls: list(20),
}).superRefine((v, ctx) => {
  if ((v.estimatedSales !== null || v.estimatedRevenue !== null) && !v.estimatesProvider)
    ctx.addIssue({ code: "custom", path: ["estimatesProvider"], message: "Tahmini satış/gelir için tahmin sağlayıcısını yazın (ör. EverBee)." });
});

/** CSV: mağaza + ilan + gözlem tek satırda (bestseller araştırması). */
export const competitorSnapshotCsvSchema = z
  .object({ shopName: reqText("shop_name", 120), segment: enumOrNull(COMPETITOR_SEGMENTS, "segment") })
  .extend(listingSchema.shape)
  .and(snapshotSchema);

export const pinterestSchema = z.object({
  term: reqText("Terim", 200),
  region: market,
  observedAt: isoDate("Gözlem tarihi"),
  trendIndex: optNumber({ label: "Trend endeksi" }),
  growthPct: optNumber({ label: "Büyüme %" }),
  category: optText(120),
  colorPalette: list(20),
  sourceUrl: optUrl,
  isEstimate: reqBool("Gerçek/tahmin"),
  confidence: optConfidence,
});

const productType = z.preprocess((v) => (v === "" || v === undefined ? null : v), z.enum(PRODUCT_TYPES).nullable());

export const opportunitySchema = z.object({
  concept: reqText("Ürün konsepti", 300),
  productType,
  targetCustomer: optText(300),
  targetRoom: optText(120),
  primaryKeyword: optText(200).transform((v) => (v ? normalizePhrase(v) : null)),
  secondaryKeywords: list(),
  demandSummary: optText(2000),
  competitionSummary: optText(2000),
  recommendedPalette: list(12),
  mainMotifs: list(20),
  differentiationStrategy: optText(2000),
  pricingOpportunity: optText(1000),
  productionRequirements: optText(1000),
  riskFactors: list(),
  recommendedNextAction: optText(500),
  status: z.enum(OPPORTUNITY_STATUSES).default("OPEN"),
  evidenceIds: z.preprocess((v) => (Array.isArray(v) ? v : v ? [v] : []), z.array(z.string().uuid()).max(100)),
  keywordIds: z.preprocess((v) => (Array.isArray(v) ? v : v ? [v] : []), z.array(z.string().uuid()).max(100)),
  pinterestIds: z.preprocess((v) => (Array.isArray(v) ? v : v ? [v] : []), z.array(z.string().uuid()).max(100)),
  listingIds: z.preprocess((v) => (Array.isArray(v) ? v : v ? [v] : []), z.array(z.string().uuid()).max(100)),
  competitorRefs: z.preprocess((v) => (Array.isArray(v) ? v : v ? [v] : []), z.array(z.string().uuid()).max(100)),
});

/** "Sage #8A9A5B, #2B2A28" → [{name, hex}] */
export function parsePalette(text: string | null | undefined) {
  const out: { name: string | null; hex: string }[] = [];
  const errors: string[] = [];
  for (const part of (text ?? "").split(/[,\n;]/).map((s) => s.trim()).filter(Boolean)) {
    const m = part.match(/#[0-9a-f]{6}\b/i);
    if (!m) {
      errors.push(`Renk kodu bulunamadı: "${part}"`);
      continue;
    }
    const name = part.replace(m[0], "").trim() || null;
    out.push({ name, hex: m[0].toUpperCase() });
  }
  return { palette: out, errors };
}

export const briefSchema = z.object({
  designName: reqText("Tasarım adı", 120),
  productType: z.enum(PRODUCT_TYPES),
  collection: optText(120),
  primaryKeyword: optText(200),
  commercialObjective: optText(500),
  targetRoom: optText(120),
  designStyle: optText(200),
  motifs: list(20),
  palette: z.string().optional(),
  composition: optText(1000),
  patternDensity: enumOrNull(PATTERN_DENSITIES, "Desen yoğunluğu"),
  physicalScale: optText(300),
  drawingTechnique: optText(300),
  background: optText(300),
  repeatType: z.preprocess((v) => (v === "" || v === undefined ? null : v), z.enum(REPEAT_TYPES).nullable()),
  repeatWidthIn: optNumber({ min: 1, max: 200, label: "Tekrar genişliği" }),
  repeatHeightIn: optNumber({ min: 1, max: 400, label: "Tekrar yüksekliği" }),
  muralWidthIn: optNumber({ min: 12, max: 1200, label: "Mural genişliği" }),
  muralHeightIn: optNumber({ min: 12, max: 600, label: "Mural yüksekliği" }),
  upperSectionPct: optNumber({ min: 1, max: 99, label: "Üst bölüm %" }),
  dividerDescription: optText(300),
  productionRequirements: optText(1000),
  differentiationPoints: list(20),
  negativePrompt: optText(1000),
});

export const supplierCatalogSchema = z
  .object({
    supplier: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : "Printseekers"), z.string().max(120)),
    supplierProductId: optText(120),
    supplierMaterialId: optText(120),
    materialId: z.preprocess((v) => (v === "" || v === undefined ? null : v), z.string().uuid().nullable()),
    productType,
    width: optNumber({ min: 0, label: "Genişlik" }),
    height: optNumber({ min: 0, label: "Yükseklik" }),
    unit: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim().toLowerCase() : "in"), z.enum(["in", "cm", "ft", "m"], { error: "Birim in, cm, ft veya m olmalı." })),
    productionCost: optNumber({ min: 0, label: "Üretim maliyeti" }),
    currency: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim().toUpperCase() : "USD"), z.string().regex(/^[A-Z]{3}$/, "Para birimi 3 harfli olmalı.")),
    shippingCost: optNumber({ min: 0, label: "Kargo maliyeti" }),
    destinationCountry: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim().toUpperCase() : null), z.string().regex(/^[A-Z]{2}$/, "Ülke 2 harfli kod olmalı.").nullable()),
    processingTimeDays: optNumber({ min: 0, max: 90, int: true, label: "Üretim süresi" }),
    shippingTimeDays: optNumber({ min: 0, max: 90, int: true, label: "Kargo süresi" }),
    productionFacility: optText(200),
    technicalSpecs: optText(2000),
    colorProfileRequirement: optText(200),
    minimumDpi: optNumber({ min: 50, max: 1200, int: true, label: "Minimum DPI" }),
    materialDocumentationUrl: optUrl,
    certifications: list(20),
    installationInstructions: optText(2000),
    returnRestrictions: optText(1000),
    lastVerifiedAt: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : null), z.string().refine((s) => !Number.isNaN(Date.parse(s)), "Doğrulama tarihi geçersiz.").transform((s) => new Date(s).toISOString()).nullable()),
    verificationSource: optText(300),
    verification: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim().toUpperCase() : "UNVERIFIED"), z.enum(VERIFICATION_STATUSES)),
    notes: optText(2000),
  })
  .superRefine((v, ctx) => {
    if (v.verification === "VERIFIED" && (!v.lastVerifiedAt || !v.verificationSource))
      ctx.addIssue({ code: "custom", path: ["verification"], message: "'Doğrulandı' için doğrulama tarihi ve kaynağı (teklif, e-posta, doküman) zorunlu." });
    if ((v.width === null) !== (v.height === null) && v.productType !== "SEAMLESS_WALLPAPER")
      ctx.addIssue({ code: "custom", path: ["height"], message: "Genişlik ve yükseklik birlikte girilmeli." });
  });

export interface CsvParseResult<T> {
  rows: T[];
  errors: string[];
}

/**
 * CSV metnini şemayla doğrular. Hata varsa hiçbir satır kullanılmamalıdır
 * (hepsi-ya-da-hiçbiri). Başlıklar snake_case → camelCase eşlenir.
 */
export function parseCsvRows<T>(text: string, schema: z.ZodType<T>, maxRows = 5000): CsvParseResult<T> {
  const raw = csvToObjects(text);
  if (raw.length === 0) return { rows: [], errors: ["CSV boş veya yalnızca başlık satırı içeriyor."] };
  if (raw.length > maxRows) return { rows: [], errors: [`En fazla ${maxRows} satır içe aktarılabilir (dosyada ${raw.length}).`] };
  const errors: string[] = [];
  const rows: T[] = [];
  raw.forEach((r, i) => {
    const obj = Object.fromEntries(Object.entries(r).map(([k, v]) => [k.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase()), v]));
    const p = schema.safeParse(obj);
    if (p.success) rows.push(p.data);
    else errors.push(`Satır ${i + 2}: ${p.error.issues.map((x) => `${x.path.join(".") || "satır"} — ${x.message}`).join("; ")}`);
  });
  return { rows: errors.length ? [] : rows, errors };
}

/** CSV şablon başlıkları (kullanıcı indirir, doldurur). */
export const CSV_TEMPLATES = {
  evidence: ["source_url", "collected_at", "market", "keyword", "category", "metric_name", "metric_value", "metric_text", "metric_definition", "is_estimate", "confidence"],
  "keyword-metrics": ["phrase", "market", "cluster", "intent", "kind", "provider", "metric_name", "metric_value", "metric_definition", "is_estimate", "confidence", "collected_at", "source_url"],
  "competitor-listings": [
    "shop_name",
    "segment",
    "etsy_listing_id",
    "listing_url",
    "title",
    "category",
    "listing_created_at",
    "observed_at",
    "bestseller_badge",
    "review_count",
    "favorite_count",
    "rating",
    "estimated_sales",
    "estimated_revenue",
    "estimates_provider",
    "sample_price",
    "full_size_price",
    "regular_price",
    "discounted_price",
    "shipping_price",
    "currency",
    "design_style",
    "main_motif",
    "target_room",
    "mockup_style",
    "dominant_colors",
    "material_options",
    "size_options",
    "seo_keyword_clusters",
    "image_urls",
  ],
  "pinterest-pin-metrics": ["pin", "period_start", "period_end", "impressions", "saves", "pin_clicks", "outbound_clicks"],
  pinterest: ["term", "region", "observed_at", "trend_index", "growth_pct", "category", "color_palette", "source_url", "is_estimate", "confidence"],
  "supplier-catalog": [
    "supplier",
    "supplier_product_id",
    "supplier_material_id",
    "product_type",
    "width",
    "height",
    "unit",
    "production_cost",
    "currency",
    "shipping_cost",
    "destination_country",
    "processing_time_days",
    "shipping_time_days",
    "production_facility",
    "technical_specs",
    "color_profile_requirement",
    "minimum_dpi",
    "material_documentation_url",
    "certifications",
    "installation_instructions",
    "return_restrictions",
    "last_verified_at",
    "verification_source",
    "verification",
    "notes",
  ],
} as const;
export type CsvTemplateName = keyof typeof CSV_TEMPLATES;
