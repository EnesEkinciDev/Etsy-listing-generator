/**
 * Başlangıç ayarları. Hepsi UNVERIFIED olarak başlar ve kullanıcı/üretim
 * partneri tarafından doğrulanana kadar müşteriye yönelik içerikte kullanılmaz.
 */
import type { BrandSettings, FeeSchedule, Material, ProductSize } from "./types";

export const DEFAULT_BRAND_SETTINGS: BrandSettings = {
  brandName: "Vesper Fern Art Co.",
  etsyShopName: "VesperFernArtCo",
  businessModel: "Print-on-Demand Wallpaper",
  productionPartner: "Printseekers",
  primaryMarket: "US",
  secondaryMarkets: ["GB", "CA", "AU", "EU"],
  positioning: "Premium, sophisticated, timeless and artistic wallpaper for thoughtfully designed homes.",
  palette: [
    { name: "Charcoal Black", hex: "#2B2A28" },
    { name: "Warm Ivory", hex: "#F6F1E7" },
    { name: "Antique Gold", hex: "#B08D57" },
    { name: "Muted Burgundy", hex: "#6E2F3A" },
    { name: "Subtle Petrol Teal", hex: "#2F5D62" },
  ],
  headingFont: "Cormorant Garamond",
  bodyFont: "Inter",
  workingTargets: {
    panelWidthIn: 28,
    masterRepeatWidthIn: 28,
    masterRepeatHeightIn: 42,
    verification: "PENDING_PARTNER",
  },
  dailyOrderTarget: 3,
  minMarginPct: 25,
  targetMarginPct: 40,
  updatedAt: new Date(0).toISOString(),
};

/**
 * Etsy ABD mağazası için başlangıç ücret tablosu. Değerler herkese açık Etsy ücret
 * sayfasındaki yaygın oranlardır ama UNVERIFIED olarak işaretlidir:
 * https://www.etsy.com/legal/fees adresinden mağaza ülkesine göre doğrulayın.
 */
/**
 * ABD'de kurulu mağaza (ABD şirketi, USD ödeme hesabı) için Etsy ücretleri.
 * Kaynaklar (2026-12-04'te okundu):
 * - Fees & Payments Policy (son güncelleme 5 Eki 2026): listing $0.20, transaction %6.5
 *   (ürün + kargo + hediye paketi; ABD'de satış vergisine uygulanmaz), Offsite Ads %15
 *   (son 365 günde $10.000+ satışta kalıcı olarak %12), sipariş başına en fazla $100,
 *   döviz dönüşümü %2.5 (yalnızca listeleme para birimi ödeme hesabından farklıysa).
 * - Help 115015628847: ABD ödeme işlem ücreti "3% + 0.25 USD"; kargo ve satış vergisi dahil
 *   toplam tutar üzerinden.
 * - Help 1500011073202: Regulatory Operating fee ABD satıcılarına uygulanmaz.
 * Ücretler değişebilir; Ayarlar → Üretim & ücretler ekranından güncellenir.
 */
export const DEFAULT_FEE_SCHEDULE: FeeSchedule = {
  id: "default-us",
  name: "Etsy ABD satıcı ücretleri (2026-12-04)",
  shopCountry: "US",
  listingFee: 0.2,
  transactionFeePct: 0.065,
  paymentProcessingPct: 0.03,
  paymentProcessingFixed: 0.25,
  regulatoryFeePct: 0,
  currencyConversionPct: 0.025,
  offsiteAdsPct: 0.15,
  offsiteAdsCap: 100,
  processingIncludesSalesTax: true,
  refundReservePct: 0.03,
  currency: "USD",
  verification: "VERIFIED",
  source: "https://www.etsy.com/legal/fees/ (5 Eki 2026) + help.etsy.com/hc/articles/115015628847 (ABD: 3% + 0.25 USD)",
  verifiedAt: "2026-12-04T00:00:00.000Z",
};

/** Eski kayıtlarda bulunmayan alanları varsayılanla tamamlar. */
export function normalizeFeeSchedule(f: Partial<FeeSchedule> & Omit<FeeSchedule, "offsiteAdsCap" | "processingIncludesSalesTax">): FeeSchedule {
  return {
    ...f,
    offsiteAdsCap: f.offsiteAdsCap === undefined ? DEFAULT_FEE_SCHEDULE.offsiteAdsCap : f.offsiteAdsCap,
    processingIncludesSalesTax: f.processingIncludesSalesTax ?? (f.shopCountry === "US"),
  };
}

/** Malzemeler: Printseekers teknik belgesiyle doğrulanana kadar iddiasız. */
export const DEFAULT_MATERIALS: Omit<Material, "id">[] = [
  { name: "Peel & Stick", supplierMaterialId: null, description: null, verification: "PENDING_PARTNER", claims: [], active: true },
  { name: "Traditional / Unpasted", supplierMaterialId: null, description: null, verification: "PENDING_PARTNER", claims: [], active: true },
  { name: "Pre-Pasted / Non-Woven", supplierMaterialId: null, description: null, verification: "PENDING_PARTNER", claims: [], active: true },
  { name: "Vinyl", supplierMaterialId: null, description: null, verification: "PENDING_PARTNER", claims: [], active: true },
];

/**
 * Kullanıcının önceki çalışmalarından bilinen ölçüler. Mural listesi eksik
 * (12 ölçünün 7'si biliniyor) — eksikler TAHMİN EDİLMEZ, kullanıcıdan beklenir.
 */
export const DEFAULT_SIZES: Omit<ProductSize, "id">[] = [
  { kind: "PANEL", label: "Panel 28 in genişlik", widthIn: 28, heightIn: null, verification: "PENDING_PARTNER", source: "Önceki çalışma", active: true },
  { kind: "SAMPLE", label: "Numune 28 × 13 in", widthIn: 28, heightIn: 13, verification: "PENDING_PARTNER", source: "Önceki çalışma", active: true },
  { kind: "SAMPLE", label: "Numune 11.7 × 8.3 in", widthIn: 11.7, heightIn: 8.3, verification: "PENDING_PARTNER", source: "Önceki çalışma", active: true },
  ...(
    [
      [84, 60],
      [96, 60],
      [96, 72],
      [108, 72],
      [120, 84],
      [120, 96],
      [132, 96],
    ] as const
  ).map(([w, h]) => ({
    kind: "MURAL" as const,
    label: `Mural ${w} × ${h} in`,
    widthIn: w,
    heightIn: h,
    verification: "PENDING_PARTNER" as const,
    source: "Spec §18 bilinen ölçüler",
    active: true,
  })),
];
