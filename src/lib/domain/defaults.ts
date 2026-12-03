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
export const DEFAULT_FEE_SCHEDULE: FeeSchedule = {
  id: "default-us",
  name: "Etsy US (doğrulanmadı)",
  shopCountry: "US",
  listingFee: 0.2,
  transactionFeePct: 0.065,
  paymentProcessingPct: 0.03,
  paymentProcessingFixed: 0.25,
  regulatoryFeePct: 0,
  currencyConversionPct: 0.025,
  offsiteAdsPct: 0.15,
  refundReservePct: 0.03,
  currency: "USD",
  verification: "UNVERIFIED",
  source: "https://www.etsy.com/legal/fees",
  verifiedAt: null,
};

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
