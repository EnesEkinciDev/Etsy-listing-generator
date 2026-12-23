/**
 * Çoklu mağaza: her Etsy mağazası ayrı bir çalışma alanıdır (workspace) ve bir iş
 * modeli taşır. İş modeli; hangi ürün tiplerinin, ölçülerin, malzemelerin ve panel
 * modüllerinin kullanılacağını belirler. Veriler mağazalar arasında karışmaz.
 */
import { DEFAULT_BRAND_SETTINGS, DEFAULT_MATERIALS, DEFAULT_SIZES } from "./defaults";
import { DEFAULT_FIGURE_SETTINGS } from "./figures";
import type { BrandSettings, Material, ProductSize, ProductType } from "./types";

/** Sıra önemlidir: ürünün ana hattı 3D figürdür, duvar kâğıdı arkada durur (bkz. figureFirst). */
export const BUSINESS_TYPES = ["FIGURE_3D", "WALLPAPER_POD"] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

export const BUSINESS_TYPE_LABELS: Record<BusinessType, string> = {
  WALLPAPER_POD: "Duvar kâğıdı (print-on-demand)",
  FIGURE_3D: "3D baskı figür (fiziksel, atölye üretimi)",
};

export interface Shop {
  id: string;
  name: string;
  businessType: BusinessType;
  /** SKU ön eki (2–4 büyük harf), ör. VF, MD. */
  skuPrefix: string;
  createdAt: string;
  /** Kullanıcı bu mağazanın üyesi mi. false: platform yöneticisinin eriştiği müşteri mağazası. */
  own?: boolean;
}

export const WALLPAPER_PRODUCT_TYPES: ProductType[] = [
  "SEAMLESS_WALLPAPER",
  "WALLPAPER_MURAL",
  "HALF_WALL",
  "TWO_SECTION",
  "BORDER_INTEGRATED",
  "ENGINEERED_VERTICAL",
  "STRIPE",
  "SAMPLE",
];
export const FIGURE_PRODUCT_TYPES: ProductType[] = ["FIGURE", "FIGURE_SET", "CUSTOM_FIGURE"];

export function productTypesFor(t: BusinessType): ProductType[] {
  return t === "FIGURE_3D" ? FIGURE_PRODUCT_TYPES : WALLPAPER_PRODUCT_TYPES;
}

export const isFigureType = (t: ProductType) => FIGURE_PRODUCT_TYPES.includes(t);

/** Bir mağazada görünmeyen (iş modeline uymayan) panel modülleri. */
export function hiddenNavFor(t: BusinessType): string[] {
  // Tasarım stüdyosu (seamless/mural brief + baskı QC), Printseekers kataloğu ve duvar mockup'ı duvar kâğıdına özgüdür.
  // Figür boy listesi ve boy maliyetleri yalnızca 3D figür mağazasında.
  return t === "FIGURE_3D" ? ["/design-studio", "/production", "/mockup-studio"] : ["/sizes", "/materials"];
}

export const SKU_PREFIX_RE = /^[A-Z]{2,4}$/;

/** Mağaza adından önerilen SKU ön eki (ör. "MinorDeitiesUS" → "MD"). */
export function suggestSkuPrefix(name: string): string {
  const caps = name.replace(/US$|Co$|Shop$/, "").match(/[A-Z]/g) ?? [];
  const fromCaps = caps.join("").slice(0, 3);
  if (fromCaps.length >= 2) return fromCaps;
  const letters = name.toUpperCase().replace(/[^A-Z]/g, "");
  return (letters.slice(0, 2) || "SH").padEnd(2, "X");
}

/**
 * MinorDeitiesUS'in herkese açık Etsy ilanlarında sunduğu boylar (2026-12-04'te okundu).
 * Satıcının kendi sunduğu ölçüler olduğu için VERIFIED; kaynak ilan metnidir.
 * Not: ProductSize genişlik alanı zorunlu olduğundan figürlerde widthIn = heightIn = boy.
 */
const FIGURE_HEIGHTS_IN = [4, 6, 8, 10, 12, 14, 16, 18, 20, 21] as const;
const cm = (inch: number) => Math.round(inch * 2.54 * 10) / 10;

export const DEFAULT_FIGURE_SIZES: Omit<ProductSize, "id">[] = FIGURE_HEIGHTS_IN.map((h) => ({
  kind: "FIGURE_HEIGHT" as const,
  label: `${h} inch / ${cm(h)} cm`,
  widthIn: h,
  heightIn: h,
  verification: "VERIFIED" as const,
  source: "MinorDeitiesUS Etsy ilanı boy seçenekleri (2026-12-04)",
  active: true,
}));

/** İlan metnindeki üretim kuralı: 40 cm'e kadar reçine, üstü PLA. */
export const DEFAULT_FIGURE_MATERIALS: Omit<Material, "id">[] = [
  {
    name: "Resin (3D printing resin)",
    supplierMaterialId: null,
    description: "40 cm'e kadar olan figürler (ilan metni).",
    verification: "VERIFIED",
    claims: [],
    active: true,
  },
  {
    name: "PLA",
    supplierMaterialId: null,
    description: "40 cm üzeri figürler (ilan metni).",
    verification: "VERIFIED",
    claims: [],
    active: true,
  },
  {
    name: "Acrylic paint (hand-painted finish)",
    supplierMaterialId: null,
    description: "Boyalı bitiş.",
    verification: "VERIFIED",
    claims: [],
    active: true,
  },
];

export function defaultBrandFor(t: BusinessType, shopName?: string): BrandSettings {
  if (t === "WALLPAPER_POD") return { ...DEFAULT_BRAND_SETTINGS, ...(shopName ? { etsyShopName: shopName } : {}) };
  return {
    ...DEFAULT_BRAND_SETTINGS,
    brandName: shopName ?? "MinorDeitiesUS",
    etsyShopName: shopName ?? "MinorDeitiesUS",
    businessModel: "3D printed collectible figures, made to order (painted / unpainted)",
    productionPartner: "Kendi atölyesi",
    primaryMarket: "US",
    secondaryMarkets: [],
    positioning: "Collector-grade 3D printed figures and dioramas, hand-finished in our New Mexico workshop.",
    palette: [
      { name: "Obsidian", hex: "#1E1B22" },
      { name: "Bone", hex: "#EFE8DC" },
      { name: "Divine Gold", hex: "#C9A24B" },
      { name: "Ember", hex: "#A23B2A" },
    ],
    // Duvar kâğıdına özgü çalışma hedefleri figür mağazasında kullanılmaz.
    workingTargets: { ...DEFAULT_BRAND_SETTINGS.workingTargets, verification: "UNVERIFIED" },
    dailyOrderTarget: 1,
    figureSettings: { ...DEFAULT_FIGURE_SETTINGS },
  };
}

export function defaultCatalogFor(t: BusinessType) {
  return t === "FIGURE_3D"
    ? { materials: DEFAULT_FIGURE_MATERIALS, sizes: DEFAULT_FIGURE_SIZES, collections: ["Gaming Figures", "Anime & Manga", "Fantasy Figures", "Mythology & History"] }
    : { materials: DEFAULT_MATERIALS, sizes: DEFAULT_SIZES, collections: ["Botanical Collection", "Stripe Collection", "Heritage Collection", "Mural Collection"] };
}

/** 3D figür mağazaları önce; aynı iş modelinde verilen sıra korunur. */
export function figureFirst<T extends { businessType?: BusinessType }>(shops: T[]): T[] {
  return [...shops].sort((a, b) => Number(b.businessType === "FIGURE_3D") - Number(a.businessType === "FIGURE_3D"));
}
