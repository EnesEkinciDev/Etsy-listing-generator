/**
 * Boy × bitiş fiyat tablosu ve figür ürünlerine yansıması.
 * Tablo satırı (figure_size_costs) mağazanın varsayılanıdır; ürün varyasyonunda girilen
 * değer her zaman önce gelir. Hiçbir yerde olmayan değer bilinmiyor kalır (0 sayılmaz).
 * Saf mantık; tarayıcıdaki canlı hesap ve sunucu aynı fonksiyonları kullanır.
 */
import type { UsageCost } from "./figure-materials";
import { sizeCostBreakdown, type FigureSizeCost, type SizeCostKey } from "./figure-sizes";
import {
  computeFigureUnitCost,
  type CostLine,
  type FigureFinish,
  type FigureShopSettings,
  type FigureUnitCost,
  type FigureVariant,
} from "./figures";
import { recommendPrice, type RecommendationOptions } from "./pricing";
import type { FeeSchedule } from "./types";

type Usage = Pick<UsageCost, "hasUsage" | "total" | "missing">;

/** Tabloda düzenlenen tutarlar. `clientPrice` ayrı tutulur: client_price_rules kuralı. */
export const SIZE_PRICE_KEYS = [
  "materialCost",
  "printCost",
  "prepCost",
  "paintCost",
  "packagingCost",
  "otherCost",
  "shippingCost",
  "shippingCharged",
  "salePrice",
  "clientPrice",
] as const;
export type SizePriceKey = (typeof SIZE_PRICE_KEYS)[number];
export type SizePriceValues = Record<SizePriceKey, number | null>;

/** Fiyat alanları "Fiyat yönetimi" yetkisi ister; diğerleri maliyettir. */
export const isPriceKey = (k: SizePriceKey) => k === "salePrice" || k === "clientPrice";

const r2 = (n: number) => Math.round(n * 100) / 100;

/** "12,50", "$12.5" → 12.5. Boş → null; sayı değilse ya da negatifse NaN. */
export function parseAmount(text: string): number | null {
  const t = text.trim().replace(/[$\s]/g, "");
  if (t === "") return null;
  // Tek ayraç ondalıktır; binlik ayraç kabul edilmez (1.250,00 yanlış okunmasın).
  return /^\d+([.,]\d{1,2})?$/.test(t) ? Number(t.replace(",", ".")) : NaN;
}

/** "%35", "35", "32,5" → sayı. Boş, geçersiz ya da 0–100 dışında → null. */
export function parseMargin(text: string): number | null {
  const n = parseAmount(text.replace("%", ""));
  return n === null || Number.isNaN(n) || n >= 100 ? null : n;
}

/** Kaydedilecek kâr marjının sorunu; sorun yoksa null. Ekran ve sunucu aynı kuralı kullanır. */
export function marginProblem(marginPct: number | null, minMarginPct: number): string | null {
  if (marginPct === null) return "Kâr marjını 0 ile 100 arasında girin. Örnek: 35";
  if (marginPct < minMarginPct) return `Kâr marjı, Ayarlar'daki minimum marjın (%${minMarginPct}) altında olamaz.`;
  return null;
}

export interface SizePricing {
  /** Üretim + ambalaj + ödediğimiz kargo. */
  totalCost: number | null;
  /** Etsy'de alıcının ödediği (mağaza indirimi düşülmüş) ürün fiyatı. */
  paidPrice: number | null;
  /** Etsy ücretleri ve rezerv düşüldükten sonra kalan. */
  profit: number | null;
  marginPct: number | null;
  recommendedPrice: number | null;
  /** Müşteri (portal) fiyatı − toplam maliyet. */
  clientProfit: number | null;
  missing: string[];
}

export function priceSizeRow(
  v: SizePriceValues,
  finish: FigureFinish,
  usage: Usage,
  fees: FeeSchedule,
  opts: RecommendationOptions,
  activeSalePct: number | null,
): SizePricing {
  const cost = sizeCostBreakdown({ ...v, finish }, finish, usage);
  const missing = [...cost.missing];
  const discountPct = (activeSalePct ?? 0) / 100;
  const out: SizePricing = {
    totalCost: cost.total,
    paidPrice: v.salePrice === null ? null : r2(v.salePrice * (1 - discountPct)),
    profit: null,
    marginPct: null,
    recommendedPrice: null,
    clientProfit: v.clientPrice === null || cost.total === null ? null : r2(v.clientPrice - cost.total),
    missing,
  };
  if (v.shippingCharged === null) missing.push("Alıcıdan alınan kargo (ücretsizse 0)");
  if (cost.total === null || v.shippingCost === null || v.shippingCharged === null) return out;
  const rec = recommendPrice(
    { price: v.salePrice, productionCost: r2(cost.total - v.shippingCost), shippingCost: v.shippingCost, shippingCharged: v.shippingCharged, discountPct },
    fees,
    opts,
  );
  return {
    ...out,
    profit: rec.breakdownAtCurrentPrice?.contributionProfit ?? null,
    marginPct: rec.breakdownAtCurrentPrice?.contributionMarginPct ?? null,
    recommendedPrice: rec.recommendedRegularPrice,
  };
}

// ───────────────────────────── Ürün varyasyonuna yansıma ─────────────────────────────

const LINE_KEYS: Partial<Record<SizeCostKey, CostLine["key"]>> = {
  materialCost: "material",
  printCost: "machine",
  prepCost: "prep",
  paintCost: "paint",
  packagingCost: "packaging",
  otherCost: "extra",
};

export interface ResolvedVariant {
  /** Boş alanları tablodan doldurulmuş varyasyon. */
  variant: FigureVariant;
  unitCost: FigureUnitCost;
  /** Tablodan gelen değerler (arayüzde "tablodan" diye işaretlenir). */
  fromTable: { cost: boolean; shippingCost: boolean; shippingCharged: boolean; price: boolean };
}

/**
 * Varyasyonda malzeme miktarı veya süre girilmişse maliyet atölye oranlarıyla hesaplanır.
 * Hiçbiri yoksa boy × bitiş tablosundaki tutarlar kullanılır.
 */
export function resolveVariant(
  v: FigureVariant,
  row: FigureSizeCost | null,
  usage: Usage,
  settings: FigureShopSettings,
  heightIn: number | null,
): ResolvedVariant {
  const variant: FigureVariant = {
    ...v,
    packagingCost: v.packagingCost ?? row?.packagingCost ?? null,
    shippingCost: v.shippingCost ?? row?.shippingCost ?? null,
    shippingCharged: v.shippingCharged ?? row?.shippingCharged ?? null,
    price: v.price ?? row?.salePrice ?? null,
  };
  const ownProduction = [v.materialQty, v.printHours, v.prepHours, v.paintHours].some((x) => x !== null);
  const tableHasProduction = usage.hasUsage || (row !== null && [row.materialCost, row.printCost, row.prepCost, row.paintCost].some((x) => x !== null));
  const useTable = !ownProduction && tableHasProduction;

  let unitCost: FigureUnitCost;
  if (useTable) {
    const values = {
      materialCost: row?.materialCost ?? null,
      printCost: row?.printCost ?? null,
      prepCost: row?.prepCost ?? null,
      paintCost: row?.paintCost ?? null,
      packagingCost: variant.packagingCost,
      otherCost: v.extraCost ?? row?.otherCost ?? null,
      // Kargo üretim maliyetine girmez; varyasyonun kargo alanından ayrıca hesaplanır.
      shippingCost: 0,
    };
    const b = sizeCostBreakdown({ ...values, finish: v.finish }, v.finish, usage);
    unitCost = {
      lines: b.lines.flatMap((l) => (LINE_KEYS[l.key] ? [{ key: LINE_KEYS[l.key]!, label: l.label, amount: l.amount }] : [])),
      total: b.total,
      missing: b.missing.map((m) => `${m} (Fiyat & maliyet tablosu)`),
      notes: ["Üretim maliyeti Fiyat & maliyet tablosundan geliyor."],
    };
  } else unitCost = computeFigureUnitCost(variant, settings, heightIn);

  return {
    variant,
    unitCost,
    fromTable: {
      cost: useTable,
      shippingCost: v.shippingCost === null && variant.shippingCost !== null,
      shippingCharged: v.shippingCharged === null && variant.shippingCharged !== null,
      price: v.price === null && variant.price !== null,
    },
  };
}
