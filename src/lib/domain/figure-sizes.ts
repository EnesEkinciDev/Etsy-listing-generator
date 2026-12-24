/**
 * 3D figür boyut listesi ve boyut başına maliyet (MinorDeitiesUS + müşteri üretimi).
 * Boyutlar `product_sizes` (kind = FIGURE_HEIGHT) tablosundadır; maliyet kalemleri her
 * boyut × bitiş için `figure_size_costs` tablosunda. Müşteri fiyatı ayrı tutulur:
 * boyuta bağlı `client_price_rules` kuralı (fiyat yönetimi yetkisi ister).
 *
 * Kurallar:
 * - Boş maliyet alanı bilinmiyor demektir, 0 sayılmaz; toplam o zaman `null` olur.
 * - "Diğer" kalemi isteğe bağlıdır (boşsa yok kabul edilir, not düşülür).
 * - Boyasız bitişte boyama maliyeti gerçekten yoktur.
 * Saf mantık; UI/DB bağımsız.
 */
import type { UsageCost } from "./figure-materials";
import type { FigureFinish, PrintMaterial } from "./figures";

export interface FigureSizeCost {
  id: string;
  sizeId: string;
  finish: FigureFinish;
  printMaterial: PrintMaterial | null;
  materialCost: number | null;
  printCost: number | null;
  /** Destek sökme, yıkama/kürleme, zımpara, montaj işçiliği. */
  prepCost: number | null;
  paintCost: number | null;
  packagingCost: number | null;
  /** Bizim ödediğimiz kargo etiketi (müşteri işinde kargo bizdense). */
  shippingCost: number | null;
  /** Mıknatıs, taban, sarf vb. Boşsa yok kabul edilir. */
  otherCost: number | null;
  /** Etsy normal satış fiyatı (indirim öncesi); üründe fiyat boşsa bu kullanılır. Eski kayıtlarda alan yoktur. */
  salePrice?: number | null;
  /** Alıcıdan alınan kargo (ücretsiz kargoda 0). */
  shippingCharged?: number | null;
  /** Bilgi amaçlı: yaklaşık baskı süresi (saat). */
  printHours: number | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export const SIZE_COST_FIELDS = [
  { key: "materialCost", label: "Malzeme (reçine / PLA)", required: true },
  { key: "printCost", label: "Baskı (makine, elektrik)", required: true },
  { key: "prepCost", label: "Hazırlık işçiliği (destek, kürleme, zımpara)", required: true },
  { key: "paintCost", label: "Boyama işçiliği", required: true, paintedOnly: true },
  { key: "packagingCost", label: "Ambalaj", required: true },
  { key: "shippingCost", label: "Kargo", required: true },
  { key: "otherCost", label: "Diğer (mıknatıs, taban, sarf)", required: false },
] as const satisfies readonly { key: keyof FigureSizeCost; label: string; required: boolean; paintedOnly?: boolean }[];

export type SizeCostKey = (typeof SIZE_COST_FIELDS)[number]["key"];

export interface SizeCostBreakdown {
  lines: { key: SizeCostKey; label: string; amount: number | null }[];
  /** Tüm zorunlu kalemler biliniyorsa toplam; aksi halde null. */
  total: number | null;
  missing: string[];
  notes: string[];
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Boy × bitiş maliyet dökümü. `usage` verilir ve kullanım satırı varsa "Malzeme" kalemi
 * malzeme listesinden (miktar × birim fiyat) hesaplanır; elle girilen malzeme tutarı yok sayılır.
 */
export function sizeCostBreakdown(
  c: Pick<FigureSizeCost, "finish" | SizeCostKey> | null,
  finish: FigureFinish,
  usage?: Pick<UsageCost, "hasUsage" | "total" | "missing">,
): SizeCostBreakdown {
  const missing: string[] = [];
  const notes: string[] = [];
  const lines = SIZE_COST_FIELDS.map((f) => {
    let amount: number | null = c ? c[f.key] : null;
    if (f.key === "materialCost" && usage?.hasUsage) {
      if (usage.total === null) {
        missing.push(`Malzeme fiyatı (${usage.missing.join(", ")})`);
        return { key: f.key, label: f.label, amount: null };
      }
      notes.push("Malzeme tutarı malzeme listesinden hesaplandı.");
      return { key: f.key, label: f.label, amount: usage.total };
    }
    if ("paintedOnly" in f && f.paintedOnly && finish === "UNPAINTED") amount = 0;
    else if (amount === null && !f.required) {
      amount = 0;
      notes.push(`${f.label} girilmedi: yoksa sorun değil.`);
    } else if (amount === null) missing.push(f.label);
    return { key: f.key, label: f.label, amount: amount === null ? null : r2(amount) };
  });
  const total = missing.length ? null : r2(lines.reduce((a, l) => a + (l.amount as number), 0));
  return { lines, total, missing, notes };
}

/** Müşteri fiyatı ile toplam maliyet arasındaki fark (kâr) ve marj. Biri yoksa null. */
export function sizeMargin(price: number | null, totalCost: number | null): { profit: number | null; marginPct: number | null } {
  if (price === null || totalCost === null) return { profit: null, marginPct: null };
  const profit = r2(price - totalCost);
  return { profit, marginPct: price > 0 ? Math.round((profit / price) * 1000) / 10 : null };
}

// ───────────────────────────── Boyut etiketi ─────────────────────────────

const cm = (inch: number) => Math.round(inch * 2.54 * 10) / 10;

/** Ekip boyu inç olarak girer; etiket "12 inch / 30.5 cm" biçiminde üretilir (Etsy ilanlarıyla aynı). */
export function figureSizeLabel(heightIn: number): string {
  const h = Math.round(heightIn * 100) / 100;
  return `${h} inch / ${cm(h)} cm`;
}

// ───────────────────────────── Etsy dosyasından boyut/bitiş tahmini ─────────────────────────────

/**
 * Etsy varyasyon metninden boyu inç olarak çıkarır: "Size: 12 inch", "12in", `12"`,
 * "30 cm". Birden fazla sayı varsa ilk ölçü birimli olan alınır. Bulunamazsa null.
 */
export function heightFromText(text: string | null): number | null {
  if (!text) return null;
  const m = text.match(/(\d+(?:[.,]\d+)?)\s*(inches|inch|in\b|"|”|cm\b)/i);
  if (!m) return null;
  const n = Number(m[1].replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return null;
  return /cm/i.test(m[2]) ? Math.round((n / 2.54) * 100) / 100 : n;
}

/** "Unpainted" / "boyasız" → UNPAINTED; "Painted" / "boyalı" → PAINTED. */
export function finishFromText(text: string | null): FigureFinish | null {
  if (!text) return null;
  const t = text.toLocaleLowerCase("tr");
  if (/\bunpainted\b|\bnot painted\b|boyasız|\braw\b|\bprimed\b/.test(t)) return "UNPAINTED";
  if (/\bpainted\b|\bhand[- ]painted\b|boyalı/.test(t)) return "PAINTED";
  return null;
}

/**
 * Varyasyon metnindeki boyu listedeki en yakın boyla eşleştirir (±0.3 in tolerans;
 * cm girilen ilanlardaki yuvarlama için). Eşleşme yoksa null.
 */
export function matchSizeFromText<S extends { id: string; heightIn: number | null; widthIn: number; active: boolean }>(sizes: S[], text: string | null): S | null {
  const h = heightFromText(text);
  if (h === null) return null;
  let best: S | null = null;
  let bestDiff = Infinity;
  for (const s of sizes) {
    if (!s.active) continue;
    const sh = s.heightIn ?? s.widthIn;
    const d = Math.abs(sh - h);
    if (d < bestDiff) {
      best = s;
      bestDiff = d;
    }
  }
  return bestDiff <= 0.3 ? best : null;
}

/**
 * Etsy dosyasından gelen satırlara boy ve bitiş ekler (varyasyon metninden). Bulunamazsa null:
 * satır yine eklenir, fiyat SKU/kelime kuralından ya da "fiyat bekleniyor" olarak kalır.
 */
export function attachSizeAndFinish<T extends { variations: string | null; itemName: string | null }>(
  rows: T[],
  sizes: { id: string; heightIn: number | null; widthIn: number; active: boolean }[],
): (T & { sizeId: string | null; finish: FigureFinish | null })[] {
  return rows.map((r) => {
    const size = matchSizeFromText(sizes, r.variations);
    return { ...r, sizeId: size?.id ?? null, finish: size ? (finishFromText(r.variations) ?? finishFromText(r.itemName)) : null };
  });
}
