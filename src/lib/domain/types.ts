/**
 * Craftspire — ortak domain tipleri.
 * Veritabanı şeması (supabase/migrations) ile birebir uyumlu tutulmalıdır.
 */

export const PRODUCT_TYPES = [
  "SEAMLESS_WALLPAPER",
  "WALLPAPER_MURAL",
  "HALF_WALL",
  "TWO_SECTION",
  "BORDER_INTEGRATED",
  "ENGINEERED_VERTICAL",
  "STRIPE",
  "SAMPLE",
  "FIGURE",
  "FIGURE_SET",
  "CUSTOM_FIGURE",
  /** Figür/duvar kâğıdı dışındaki her ürün; türünü product_categories belirler. */
  "GENERAL",
] as const;
export type ProductType = (typeof PRODUCT_TYPES)[number];

export const PRODUCT_TYPE_LABELS: Record<ProductType, string> = {
  SEAMLESS_WALLPAPER: "Seamless duvar kâğıdı",
  WALLPAPER_MURAL: "Duvar muralı",
  HALF_WALL: "Yarım duvar (half-wall)",
  TWO_SECTION: "İki bölümlü",
  BORDER_INTEGRATED: "Bordürlü",
  ENGINEERED_VERTICAL: "Dikey engineered desen",
  STRIPE: "Çizgili (stripe)",
  SAMPLE: "Numune",
  FIGURE: "3D figür",
  FIGURE_SET: "3D figür seti",
  CUSTOM_FIGURE: "Kişiye özel 3D figür",
  GENERAL: "Diğer ürün çeşidi",
};

export const REPEAT_TYPES = ["STRAIGHT", "HALF_DROP", "BRICK", "ENGINEERED", "NONE"] as const;
export type RepeatType = (typeof REPEAT_TYPES)[number];

export const REPEAT_TYPE_LABELS: Record<RepeatType, string> = {
  STRAIGHT: "Straight repeat",
  HALF_DROP: "Half-drop repeat",
  BRICK: "Brick repeat",
  ENGINEERED: "Engineered repeat",
  NONE: "Tekrarsız (mural)",
};

export const LIFECYCLE_STATUSES = [
  "DISCOVERED",
  "RESEARCHED",
  "VALIDATED",
  "DESIGN_PENDING",
  "DESIGN_GENERATED",
  "DESIGN_APPROVED",
  "PRINT_QC_PENDING",
  "MOCKUP_PENDING",
  "MOCKUP_APPROVED",
  "LISTING_GENERATED",
  "PRICING_VALIDATED",
  "READY_TO_PUBLISH",
  "PUBLISHED",
  "TESTING",
  "OPTIMIZING",
  "WINNER",
  "SCALING",
  "ARCHIVED",
] as const;
export type LifecycleStatus = (typeof LIFECYCLE_STATUSES)[number];

export const FILE_STAGES = [
  "ORIGINAL",
  "WORKING",
  "UPSCALED",
  "PRINT_CANDIDATE",
  "PRINT_APPROVED",
  "ARCHIVED",
] as const;
export type FileStage = (typeof FILE_STAGES)[number];

export const QC_STATUSES = ["NOT_STARTED", "PENDING", "PASSED", "FAILED", "NEEDS_REVIEW"] as const;
export type QcStatus = (typeof QC_STATUSES)[number];

/** Bir bilginin doğrulanma durumu. Doğrulanmamış bilgi müşteriye gösterilmez. */
export const VERIFICATION_STATUSES = ["UNVERIFIED", "PENDING_PARTNER", "VERIFIED"] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export const SIZE_KINDS = ["PANEL", "ROLL", "SAMPLE", "MURAL", "FIGURE_HEIGHT"] as const;
export type SizeKind = (typeof SIZE_KINDS)[number];

export const SIZE_KIND_LABELS: Record<SizeKind, string> = {
  PANEL: "Panel",
  ROLL: "Rulo",
  SAMPLE: "Numune",
  MURAL: "Mural",
  FIGURE_HEIGHT: "Figür yüksekliği",
};

export type DataOrigin = "REAL" | "DEMO" | "IMPORTED";

export interface BrandSettings {
  brandName: string;
  etsyShopName: string;
  businessModel: string;
  productionPartner: string;
  primaryMarket: string;
  secondaryMarkets: string[];
  positioning: string;
  palette: { name: string; hex: string }[];
  headingFont: string;
  bodyFont: string;
  /** Çalışma hedefleri — üretim partneri doğrulayana kadar UNVERIFIED. */
  workingTargets: {
    panelWidthIn: number;
    masterRepeatWidthIn: number;
    masterRepeatHeightIn: number;
    verification: VerificationStatus;
  };
  dailyOrderTarget: number;
  minMarginPct: number;
  targetMarginPct: number;
  /** Fırsat skoru ağırlıkları (toplam 100). Yoksa varsayılan ağırlıklar. */
  scoreWeights?: Record<string, number>;
  /** Otomatik üretim kuyruğu eşikleri. */
  scoreThresholds?: { minConfidenceForAutoQueue: number; minCoverageForAutoQueue: number };
  /** Yalnızca 3D figür mağazaları: atölye maliyet oranları ve satış ayarları (bkz. domain/figures.ts). */
  figureSettings?: import("./figures").FigureShopSettings;
  /** Duvar kâğıdı kural seti sürümü (ör. "vf-gemini-1.0"); null/yok: en güncel. */
  wallpaperPlaybookVersion?: string | null;
  /** Ücret tablosu: platform varsayılanını mı (varsayılan) yoksa mağazanın kendi tablosunu mu kullanır. */
  feeSource?: import("./platform-defaults").FeeSource;
  updatedAt: string;
}

export interface Collection {
  id: string;
  name: string;
  family: string | null;
  description: string | null;
  createdAt: string;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  collectionId: string | null;
  productType: ProductType;
  designVersion: number;
  status: LifecycleStatus;
  repeatWidthIn: number | null;
  repeatHeightIn: number | null;
  repeatType: RepeatType | null;
  primaryKeyword: string | null;
  targetRoom: string | null;
  designStyle: string | null;
  targetMarket: string;
  processingTimeDays: number | null;
  productionLocation: string | null;
  etsyListingId: string | null;
  opportunityScore: number | null;
  dataConfidence: number | null;
  qcStatus: QcStatus;
  notes: string | null;
  origin: DataOrigin;
  createdAt: string;
  updatedAt: string;
}

export interface Material {
  id: string;
  name: string;
  supplierMaterialId: string | null;
  description: string | null;
  verification: VerificationStatus;
  /** Doğrulanmış teknik iddialar (ör. "PVC-free"), her biri kaynak belgeye bağlı. */
  claims: { claim: string; documentRef: string | null; verified: boolean }[];
  active: boolean;
}

export interface ProductSize {
  id: string;
  kind: SizeKind;
  label: string;
  widthIn: number;
  /** Panel/rulo için null olabilir (yükseklik duvar ölçüsüne göre belirlenir). */
  heightIn: number | null;
  verification: VerificationStatus;
  source: string | null;
  active: boolean;
}

export interface ProductVariant {
  id: string;
  productId: string;
  materialId: string;
  sizeId: string;
  productionCost: number | null;
  shippingCost: number | null;
  price: number | null;
  currency: string;
  costVerifiedAt: string | null;
  costSource: string | null;
  active: boolean;
}

export interface ArtworkAsset {
  id: string;
  productId: string;
  designVersion: number;
  stage: FileStage;
  fileName: string;
  storagePath: string;
  mimeType: string;
  bytes: number;
  sha256: string;
  widthPx: number | null;
  heightPx: number | null;
  parentAssetId: string | null;
  createdAt: string;
}

export interface Order {
  id: string;
  externalOrderId: string | null;
  orderedAt: string;
  isSample: boolean;
  grossRevenue: number;
  netRevenue: number | null;
  contributionProfit: number | null;
  currency: string;
  origin: DataOrigin;
}

export interface DailyShopMetric {
  date: string; // YYYY-MM-DD
  visits: number | null;
  adSpend: number | null;
  adRevenue: number | null;
  activeListings: number | null;
  origin: DataOrigin;
}

export interface ActivityLog {
  id: string;
  actor: string;
  action: string;
  entityType: string;
  entityId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface FeeSchedule {
  id: string;
  name: string;
  shopCountry: string;
  listingFee: number;
  transactionFeePct: number;
  paymentProcessingPct: number;
  paymentProcessingFixed: number;
  regulatoryFeePct: number;
  currencyConversionPct: number;
  offsiteAdsPct: number;
  /** Tek siparişte Offsite Ads ücretinin üst sınırı (USD); sınır yoksa null. */
  offsiteAdsCap: number | null;
  /** Ödeme işlem ücreti alıcıdan tahsil edilen satış vergisini de kapsıyor mu (ABD: evet). */
  processingIncludesSalesTax: boolean;
  refundReservePct: number;
  currency: string;
  verification: VerificationStatus;
  source: string | null;
  verifiedAt: string | null;
  /** Değer platform varsayılanından geliyor (mağazanın kendi tablosu değil). */
  fromPlatform?: boolean;
}
