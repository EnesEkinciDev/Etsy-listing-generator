/**
 * Pazar istihbaratı, fırsat ve üretim varlıkları (Faz 2–3).
 * Kurallar (spec §7–§11, §19):
 * - Her metrik kaynağı, toplama tarihi, tanımı ve gerçek/tahmin bilgisiyle saklanır.
 * - Farklı sağlayıcıların arama hacimleri aynı metrik sayılmaz (provider + metric_name birlikte).
 * - Sağlayıcı satış tahmini gerçekleşmiş satış değildir.
 * - Veri yoksa null; sıfır uydurulmaz.
 */
import type { OpportunityFactor, ScoreWeights } from "./scoring";
import type { DataOrigin, ProductType, RepeatType, VerificationStatus } from "./types";

export const DATA_SOURCE_KINDS = ["API", "CSV", "XLSX", "MANUAL", "PUBLIC_PAGE"] as const;
export type DataSourceKind = (typeof DATA_SOURCE_KINDS)[number];
export const DATA_SOURCE_KIND_LABELS: Record<DataSourceKind, string> = {
  API: "Resmî API",
  CSV: "CSV raporu",
  XLSX: "XLSX raporu",
  MANUAL: "Manuel gözlem",
  PUBLIC_PAGE: "Herkese açık sayfa (manuel)",
};

export interface DataSource {
  id: string;
  name: string;
  kind: DataSourceKind;
  accessTermsUrl: string | null;
  termsVerifiedAt: string | null;
  notes: string | null;
  createdAt: string;
}

/** market_research satırı: tek bir kanıt/metrik gözlemi. */
export interface MarketEvidence {
  id: string;
  dataSourceId: string | null;
  sourceUrl: string | null;
  collectedAt: string;
  market: string;
  keyword: string | null;
  category: string | null;
  metricName: string;
  metricValue: number | null;
  metricText: string | null;
  metricDefinition: string;
  isEstimate: boolean;
  confidence: number | null;
  origin: DataOrigin;
  createdAt: string;
}

export const COMPETITOR_SEGMENTS = ["HIGH_VOLUME", "PREMIUM", "EMERGING", "NICHE", "POD", "ESTABLISHED_BRAND"] as const;
export type CompetitorSegment = (typeof COMPETITOR_SEGMENTS)[number];
export const SEGMENT_LABELS: Record<CompetitorSegment, string> = {
  HIGH_VOLUME: "Yüksek hacimli satıcı",
  PREMIUM: "Premium satıcı",
  EMERGING: "Yükselen rakip",
  NICHE: "Niş uzman",
  POD: "Print-on-demand satıcı",
  ESTABLISHED_BRAND: "Yerleşik iç mimari markası",
};

export interface Competitor {
  id: string;
  shopName: string;
  shopUrl: string | null;
  segment: CompetitorSegment | null;
  isBenchmark: boolean;
  notes: string | null;
  origin: DataOrigin;
  createdAt: string;
}

export interface CompetitorListing {
  id: string;
  competitorId: string | null;
  etsyListingId: string | null;
  listingUrl: string | null;
  title: string | null;
  category: string | null;
  listingCreatedAt: string | null;
  designStyle: string | null;
  mainMotif: string | null;
  targetRoom: string | null;
  mockupStyle: string | null;
  dominantColors: string[];
  materialOptions: string[];
  sizeOptions: string[];
  seoKeywordClusters: string[];
  origin: DataOrigin;
  createdAt: string;
}

/** Zaman serisi gözlemi — üzerine yazılmaz, her gözlem yeni satır. */
export interface CompetitorSnapshot {
  id: string;
  competitorListingId: string;
  observedAt: string;
  dataSourceId: string | null;
  bestsellerBadge: boolean | null;
  reviewCount: number | null;
  favoriteCount: number | null;
  rating: number | null;
  /** Sağlayıcı tahmini — GERÇEK SATIŞ DEĞİL. */
  estimatedSales: number | null;
  estimatedRevenue: number | null;
  estimatesProvider: string | null;
  /** Numune fiyatı tam boy fiyatla karşılaştırılmaz. */
  samplePrice: number | null;
  fullSizePrice: number | null;
  regularPrice: number | null;
  discountedPrice: number | null;
  shippingPrice: number | null;
  currency: string;
  imageUrls: string[];
}

export const KEYWORD_INTENTS = ["PURCHASE", "INSPIRATION", "NAVIGATIONAL", "UNKNOWN"] as const;
export type KeywordIntent = (typeof KEYWORD_INTENTS)[number];
export const INTENT_LABELS: Record<KeywordIntent, string> = {
  PURCHASE: "Satın alma",
  INSPIRATION: "İlham",
  NAVIGATIONAL: "Yönlendirme",
  UNKNOWN: "Bilinmiyor",
};
export const KEYWORD_KINDS = ["BROAD", "NICHE", "ROOM", "LONG_TAIL"] as const;
export type KeywordKind = (typeof KEYWORD_KINDS)[number];
export const KEYWORD_KIND_LABELS: Record<KeywordKind, string> = {
  BROAD: "Geniş",
  NICHE: "Niş",
  ROOM: "Oda odaklı",
  LONG_TAIL: "Uzun kuyruk",
};

export interface Keyword {
  id: string;
  phrase: string;
  market: string;
  cluster: string | null;
  intent: KeywordIntent | null;
  kind: KeywordKind | null;
  createdAt: string;
}

export interface KeywordMetric {
  id: string;
  keywordId: string;
  dataSourceId: string | null;
  provider: string;
  metricName: string;
  metricValue: number | null;
  metricDefinition: string | null;
  isEstimate: boolean;
  confidence: number | null;
  collectedAt: string;
  sourceUrl: string | null;
}

export interface PinterestTrend {
  id: string;
  term: string;
  region: string;
  observedAt: string;
  trendIndex: number | null;
  growthPct: number | null;
  category: string | null;
  colorPalette: string[];
  sourceUrl: string | null;
  isEstimate: boolean;
  confidence: number | null;
  origin: DataOrigin;
}

export const EVIDENCE_TYPES = ["market_research", "keyword", "competitor_listing", "pinterest_trend"] as const;
export type EvidenceType = (typeof EVIDENCE_TYPES)[number];
export interface EvidenceRef {
  type: EvidenceType;
  id: string;
  note?: string | null;
}

export const OPPORTUNITY_STATUSES = ["OPEN", "CONVERTED", "REJECTED", "ARCHIVED"] as const;
export type OpportunityStatus = (typeof OPPORTUNITY_STATUSES)[number];
export const OPPORTUNITY_STATUS_LABELS: Record<OpportunityStatus, string> = {
  OPEN: "Açık",
  CONVERTED: "Ürüne dönüştü",
  REJECTED: "Reddedildi",
  ARCHIVED: "Arşivlendi",
};

export interface Opportunity {
  id: string;
  concept: string;
  productType: ProductType | null;
  targetCustomer: string | null;
  targetRoom: string | null;
  primaryKeyword: string | null;
  secondaryKeywords: string[];
  marketEvidence: EvidenceRef[];
  competitorRefs: string[];
  demandIndicators: { summary?: string | null };
  competitionIndicators: { summary?: string | null };
  recommendedPalette: string[];
  mainMotifs: string[];
  differentiationStrategy: string | null;
  pricingOpportunity: string | null;
  productionRequirements: string | null;
  riskFactors: string[];
  recommendedNextAction: string | null;
  status: OpportunityStatus;
  productId: string | null;
  origin: DataOrigin;
  createdAt: string;
  updatedAt: string;
}

export interface StoredFactorInput {
  value: number | null;
  confidence: number;
  source: string | null;
}

export interface OpportunityScoreRecord {
  id: string;
  opportunityId: string;
  computedAt: string;
  weights: ScoreWeights;
  factorInputs: Partial<Record<OpportunityFactor, StoredFactorInput>>;
  opportunityScore: number | null;
  dataConfidence: number;
  coveragePct: number;
  provisional: boolean;
  classification: string | null;
  missingFactors: string[];
}

export const DESIGN_STATUSES = ["DRAFT", "PROMPT_READY", "GENERATED", "APPROVED", "REJECTED"] as const;
export type DesignStatus = (typeof DESIGN_STATUSES)[number];
export const DESIGN_STATUS_LABELS: Record<DesignStatus, string> = {
  DRAFT: "Taslak brief",
  PROMPT_READY: "Prompt hazır",
  GENERATED: "Tasarım yüklendi",
  APPROVED: "Onaylandı",
  REJECTED: "Reddedildi",
};

export const PATTERN_DENSITIES = ["SPARSE", "MEDIUM", "DENSE"] as const;
export type PatternDensity = (typeof PATTERN_DENSITIES)[number];

/** Spec §13 Product Brief alanları (+ prompt motoru için ayrıntılar). */
export interface ProductBrief {
  designName: string;
  sku: string;
  productType: ProductType;
  collection: string | null;
  designVersion: number;
  primaryKeyword: string | null;
  commercialObjective: string | null;
  targetRoom: string | null;
  designStyle: string | null;
  motifs: string[];
  palette: { name: string | null; hex: string }[];
  composition: string | null;
  patternDensity: PatternDensity | null;
  /** Fiziksel ölçek açıklaması, ör. "main peony motif about 9 in tall". */
  physicalScale: string | null;
  drawingTechnique: string | null;
  background: string | null;
  repeatType: RepeatType | null;
  repeatWidthIn: number | null;
  repeatHeightIn: number | null;
  /** Mural için hedef duvar ölçüsü (inç). */
  muralWidthIn: number | null;
  muralHeightIn: number | null;
  /** Half-wall / iki bölümlü ürünler: üst bölüm yüzdesi (ürüne özel; zorunlu değil). */
  upperSectionPct: number | null;
  dividerDescription: string | null;
  productionRequirements: string | null;
  differentiationPoints: string[];
  /** Kullanıcının ek negatif prompt maddeleri. */
  negativePrompt: string | null;
  sourceOpportunityId: string | null;
}

export interface DesignVersion {
  id: string;
  productId: string;
  version: number;
  brief: ProductBrief;
  prompt: string | null;
  negativePrompt: string | null;
  paletteId: string | null;
  layoutSpec: Record<string, unknown>;
  status: DesignStatus;
  createdAt: string;
}

/** Printseekers üretim kataloğu satırı. Yeni teklif = yeni satır (geçmiş korunur). */
export interface SupplierCatalogItem {
  id: string;
  supplier: string;
  supplierProductId: string | null;
  materialId: string | null;
  productType: ProductType | null;
  width: number | null;
  height: number | null;
  unit: string;
  productionCost: number | null;
  currency: string;
  shippingCost: number | null;
  destinationCountry: string | null;
  processingTimeDays: number | null;
  shippingTimeDays: number | null;
  productionFacility: string | null;
  technicalSpecs: Record<string, unknown>;
  colorProfileRequirement: string | null;
  minimumDpi: number | null;
  materialDocumentationUrl: string | null;
  certifications: string[];
  installationInstructions: string | null;
  returnRestrictions: string | null;
  lastVerifiedAt: string | null;
  verificationSource: string | null;
  verification: VerificationStatus;
  notes: string | null;
  validFrom: string;
  createdAt: string;
}

export const QC_CHECK_TYPES = ["PRINT", "MOCKUP", "LISTING", "COMMERCIAL"] as const;
export type QcCheckType = (typeof QC_CHECK_TYPES)[number];
export type QcSeverity = "INFO" | "WARN" | "SEVERE";

export interface QcResult {
  id: string;
  productId: string | null;
  artworkAssetId: string | null;
  /** Mockup QC satırlarında dolu (check_type = MOCKUP). */
  mockupAssetId?: string | null;
  checkType: QcCheckType;
  checkName: string;
  /** null = otomatik karar verilemez, görsel kontrol gerekir. */
  passed: boolean | null;
  severity: QcSeverity | null;
  score: number | null;
  details: Record<string, unknown>;
  checkedAt: string;
}

// ───────────────────────────── Hesaplamalar ─────────────────────────────

const DAY = 86_400_000;

export interface ListingMomentum {
  observations: number;
  /** İlk ve son gözlem arasındaki gün. */
  windowDays: number | null;
  reviewsPerDay: number | null;
  favoritesPerDay: number | null;
  reviewDelta: number | null;
  favoriteDelta: number | null;
  /** Son gözlemdeki değerler. */
  latest: CompetitorSnapshot | null;
  /** Sağlayıcı satış tahmini kullanıldıysa uyarı. */
  notes: string[];
}

/**
 * Bir rakip ilanın büyüme momentumu: yalnızca zaman içindeki DEĞİŞİMLERE bakar.
 * Birikmiş yorum sayısı (yaşa bağlı) momentum yerine kullanılmaz.
 * `windowDays` verilirse son gözlemden geriye o kadar günlük pencere alınır.
 */
export function listingMomentum(snapshots: CompetitorSnapshot[], windowDays?: number): ListingMomentum {
  const sorted = [...snapshots].sort((a, b) => a.observedAt.localeCompare(b.observedAt));
  const latest = sorted.at(-1) ?? null;
  const notes: string[] = [];
  if (!latest) return { observations: 0, windowDays: null, reviewsPerDay: null, favoritesPerDay: null, reviewDelta: null, favoriteDelta: null, latest, notes: ["Gözlem yok."] };
  const lastT = Date.parse(latest.observedAt);
  const inWindow = windowDays ? sorted.filter((s) => lastT - Date.parse(s.observedAt) <= windowDays * DAY) : sorted;
  const first = inWindow[0];
  const days = (lastT - Date.parse(first.observedAt)) / DAY;
  if (inWindow.length < 2 || days < 1) {
    notes.push("Momentum için en az 1 gün arayla iki gözlem gerekir.");
    return { observations: inWindow.length, windowDays: null, reviewsPerDay: null, favoritesPerDay: null, reviewDelta: null, favoriteDelta: null, latest, notes };
  }
  const delta = (k: "reviewCount" | "favoriteCount") => {
    // Pencere içinde bu metriğin bilinen ilk ve son değeri
    const known = inWindow.filter((s) => s[k] !== null);
    if (known.length < 2) return { d: null, perDay: null };
    const a = known[0];
    const b = known.at(-1)!;
    const span = (Date.parse(b.observedAt) - Date.parse(a.observedAt)) / DAY;
    if (span < 1) return { d: null, perDay: null };
    const d = (b[k] as number) - (a[k] as number);
    return { d, perDay: Math.round((d / span) * 100) / 100 };
  };
  const r = delta("reviewCount");
  const f = delta("favoriteCount");
  if (r.d !== null && r.d < 0) notes.push("Yorum sayısı azalmış görünüyor; gözlem verisini kontrol edin.");
  if (inWindow.some((s) => s.estimatedSales !== null)) notes.push("Tahmini satışlar sağlayıcı tahminidir, gerçek satış değildir.");
  return {
    observations: inWindow.length,
    windowDays: Math.round(days * 10) / 10,
    reviewsPerDay: r.perDay,
    favoritesPerDay: f.perDay,
    reviewDelta: r.d,
    favoriteDelta: f.d,
    latest,
    notes,
  };
}

/** Her (sağlayıcı, metrik) çifti için en son değer. Sağlayıcılar birleştirilmez. */
export function latestKeywordMetrics(metrics: KeywordMetric[]): KeywordMetric[] {
  const byKey = new Map<string, KeywordMetric>();
  for (const m of metrics) {
    const k = `${m.keywordId}|${m.provider.toLowerCase()}|${m.metricName.toLowerCase()}`;
    const prev = byKey.get(k);
    if (!prev || prev.collectedAt < m.collectedAt) byKey.set(k, m);
  }
  return [...byKey.values()].sort((a, b) => a.provider.localeCompare(b.provider) || a.metricName.localeCompare(b.metricName));
}

/** Rakip fiyat karşılaştırması: numune ve tam boy fiyatları ayrı istatistik. */
export function priceStats(values: (number | null)[]) {
  const xs = values.filter((v): v is number => v !== null && Number.isFinite(v)).sort((a, b) => a - b);
  if (xs.length === 0) return null;
  const mid = Math.floor(xs.length / 2);
  const median = xs.length % 2 ? xs[mid] : (xs[mid - 1] + xs[mid]) / 2;
  return { n: xs.length, min: xs[0], max: xs.at(-1)!, median: Math.round(median * 100) / 100 };
}

/** Anahtar kelimeyi karşılaştırma için normalize eder (küçük harf, tek boşluk). */
export const normalizePhrase = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Virgül/satır ile ayrılmış listeyi diziye çevirir. */
export const splitList = (s: string | null | undefined) =>
  (s ?? "")
    .split(/[,\n;|]/)
    .map((x) => x.trim())
    .filter(Boolean);
