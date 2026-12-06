/**
 * 3D atölye malzeme listesi (reçine, PLA, boya, astar, sarf…) ve boy başına malzeme kullanımı.
 * Ekip paket boyutunu ve paket fiyatını girer; birim fiyat ($/ml, $/g, $/adet) buradan hesaplanır.
 * Bir boy × bitiş için kullanım girilmişse o boyun "Malzeme" maliyeti kullanımdan hesaplanır.
 * Eksik fiyat 0 sayılmaz: tutar null olur ve hangi malzemenin fiyatı eksik olduğu söylenir.
 * Saf mantık; UI/DB bağımsız.
 */
import type { FigureFinish } from "./figures";

export const MATERIAL_CATEGORIES = ["RESIN", "FILAMENT", "PAINT", "PRIMER", "CONSUMABLE", "HARDWARE", "PACKAGING", "OTHER"] as const;
export type MaterialCategory = (typeof MATERIAL_CATEGORIES)[number];
export const MATERIAL_CATEGORY_LABELS: Record<MaterialCategory, string> = {
  RESIN: "Reçine",
  FILAMENT: "Filament (PLA vb.)",
  PAINT: "Boya",
  PRIMER: "Astar / vernik",
  CONSUMABLE: "Sarf (eldiven, IPA, zımpara…)",
  HARDWARE: "Parça (mıknatıs, taban, vida…)",
  PACKAGING: "Ambalaj",
  OTHER: "Diğer",
};

export const MATERIAL_UNITS = ["ml", "g", "pcs"] as const;
export type MaterialUnit = (typeof MATERIAL_UNITS)[number];
export const MATERIAL_UNIT_LABELS: Record<MaterialUnit, string> = { ml: "ml", g: "gram", pcs: "adet" };

/** Kategoriye göre önerilen birim (formda varsayılan). */
export const DEFAULT_UNIT: Record<MaterialCategory, MaterialUnit> = {
  RESIN: "ml",
  FILAMENT: "g",
  PAINT: "ml",
  PRIMER: "ml",
  CONSUMABLE: "pcs",
  HARDWARE: "pcs",
  PACKAGING: "pcs",
  OTHER: "pcs",
};

export interface FigureMaterial {
  id: string;
  name: string;
  category: MaterialCategory;
  unit: MaterialUnit;
  /** Paket içeriği (ör. 1000 ml şişe, 1000 g makara, 10 adet). */
  packSize: number | null;
  /** Paket fiyatı (USD). */
  packPrice: number | null;
  currency: string;
  supplier: string | null;
  note: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MaterialUsage {
  id: string;
  sizeId: string;
  finish: FigureFinish;
  materialId: string;
  /** Malzemenin biriminde (ml / g / adet). */
  quantity: number;
  createdAt: string;
  updatedAt: string;
}

/** Birim fiyat = paket fiyatı / paket içeriği (4 ondalık). Biri eksikse null. */
export function materialUnitCost(m: Pick<FigureMaterial, "packSize" | "packPrice">): number | null {
  if (m.packSize === null || m.packPrice === null || m.packSize <= 0) return null;
  return Math.round((m.packPrice / m.packSize) * 10_000) / 10_000;
}

export interface UsageLine {
  usageId: string;
  materialId: string;
  name: string;
  quantity: number;
  unit: MaterialUnit | null;
  unitCost: number | null;
  amount: number | null;
}

export interface UsageCost {
  lines: UsageLine[];
  /** Kullanım yoksa veya bir malzemenin fiyatı bilinmiyorsa null. */
  total: number | null;
  /** Fiyatı eksik (ya da silinmiş) malzemeler. */
  missing: string[];
  /** Bu boy × bitiş için en az bir kullanım satırı var mı (varsa elle tutar yerine bu kullanılır). */
  hasUsage: boolean;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function usageCost(usages: Pick<MaterialUsage, "id" | "materialId" | "quantity">[], materials: FigureMaterial[]): UsageCost {
  const missing: string[] = [];
  const lines = usages.map((u) => {
    const m = materials.find((x) => x.id === u.materialId);
    const unitCost = m ? materialUnitCost(m) : null;
    if (unitCost === null) missing.push(m ? m.name : "Bilinmeyen malzeme");
    return {
      usageId: u.id,
      materialId: u.materialId,
      name: m?.name ?? "Bilinmeyen malzeme",
      quantity: u.quantity,
      unit: m?.unit ?? null,
      unitCost,
      amount: unitCost === null ? null : r2(unitCost * u.quantity),
    };
  });
  const hasUsage = lines.length > 0;
  const total = !hasUsage || missing.length ? null : r2(lines.reduce((a, l) => a + (l.amount as number), 0));
  return { lines, total, missing, hasUsage };
}

/** "$0.0300 / ml" gibi gösterim. */
export function formatUnitCost(v: number | null, unit: MaterialUnit): string {
  if (v === null) return "—";
  return `$${v < 1 ? v.toFixed(4) : v.toFixed(2)} / ${MATERIAL_UNIT_LABELS[unit]}`;
}
