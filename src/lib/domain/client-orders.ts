/**
 * 3D müşteri portalı: müşteri siparişleri ve aylık kazançlar.
 * Etsy'nin Shop Manager → Settings → Options → Download Data → Orders ekranından
 * indirilen CSV'ler (ya da Excel'de açılıp .xlsx kaydedilmiş hâlleri) içe aktarılır.
 * Saf mantık; UI/DB bağımsız.
 */
import type { FigureFinish } from "./figures";
import type { DataOrigin } from "./types";

export const CLIENT_ORDER_STATUSES = ["RECEIVED", "IN_PRODUCTION", "PAINTING", "PACKED", "SHIPPED", "DELIVERED", "CANCELLED"] as const;
export type ClientOrderStatus = (typeof CLIENT_ORDER_STATUSES)[number];
export const CLIENT_ORDER_STATUS_LABELS: Record<ClientOrderStatus, string> = {
  RECEIVED: "Alındı",
  IN_PRODUCTION: "Üretimde",
  PAINTING: "Boyanıyor",
  PACKED: "Paketlendi",
  SHIPPED: "Kargolandı",
  DELIVERED: "Teslim edildi",
  CANCELLED: "İptal",
};

/** Henüz elimizden çıkmamış siparişler. */
export const OPEN_ORDER_STATUSES = ["RECEIVED", "IN_PRODUCTION", "PAINTING", "PACKED"] as const satisfies readonly ClientOrderStatus[];
export const isOpenOrder = (s: ClientOrderStatus) => (OPEN_ORDER_STATUSES as readonly ClientOrderStatus[]).includes(s);

/**
 * Siparişin geçtiği adımlar ve bulunduğu adım. Boyasız figürde “Boyanıyor” adımı yoktur
 * (ekip yine de seçtiyse gösterilir). İptal edilen siparişin adımı olmaz: null.
 */
export function orderProgress(o: Pick<ClientOrder, "status" | "finish">): { steps: ClientOrderStatus[]; index: number } | null {
  if (o.status === "CANCELLED") return null;
  const steps = CLIENT_ORDER_STATUSES.filter((s) => s !== "CANCELLED" && (s !== "PAINTING" || o.finish !== "UNPAINTED" || o.status === "PAINTING"));
  return { steps, index: steps.indexOf(o.status) };
}

export type ClientOrderSource = "ETSY_ORDER_ITEMS" | "ETSY_ORDERS" | "MANUAL";
export const CLIENT_ORDER_SOURCE_LABELS: Record<ClientOrderSource, string> = {
  ETSY_ORDER_ITEMS: "Etsy · Order Items",
  ETSY_ORDERS: "Etsy · Orders",
  MANUAL: "Şablon / elle",
};

export interface FigureClient {
  id: string;
  name: string;
  contactEmail: string | null;
  contactName: string | null;
  phone: string | null;
  etsyShopName: string | null;
  etsyShopUrl: string | null;
  notes: string | null;
  active: boolean;
  /** Müşteri portal karşılamasını kapattığında dolar. */
  onboardedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClientOrder {
  id: string;
  clientId: string;
  dedupeKey: string;
  sourceType: ClientOrderSource;
  externalOrderId: string | null;
  transactionId: string | null;
  saleDate: string | null;
  itemName: string | null;
  variations: string | null;
  sku: string | null;
  quantity: number | null;
  itemTotal: number | null;
  currency: string;
  shipName: string | null;
  shipAddress1: string | null;
  shipAddress2: string | null;
  shipCity: string | null;
  shipState: string | null;
  shipZip: string | null;
  shipCountry: string | null;
  dateShipped: string | null;
  status: ClientOrderStatus;
  trackingCode: string | null;
  teamNote: string | null;
  /** Fiyat listesinden: birim fiyat ve ödenecek tutar. Kural yoksa null (fiyat bekleniyor). */
  unitPrice: number | null;
  amountDue: number | null;
  priceRuleId: string | null;
  /** Ekip tutarı elle girdiyse true; yeniden fiyatlandırma bu satırı değiştirmez. */
  priceManual: boolean;
  /** Boyut listesinden seçilen boy (3D figür) ve bitiş. Etsy dosyasında varyasyondan tahmin edilir. */
  sizeId: string | null;
  finish: FigureFinish | null;
  origin: DataOrigin;
  uploadedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClientEarning {
  id: string;
  clientId: string;
  /** Ayın ilk günü, YYYY-MM-01. */
  periodMonth: string;
  grossSales: number | null;
  etsyFees: number | null;
  adSpend: number | null;
  netEarnings: number | null;
  /** Ekibin girdiği pay (komisyon / üretim bedeli). Müşteri değiştiremez. */
  ourShare: number | null;
  currency: string;
  clientNote: string | null;
  teamNote: string | null;
  origin: DataOrigin;
  enteredBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export type NewClientOrder = Omit<ClientOrder, "id" | "createdAt" | "updatedAt">;

// ───────────────────────────── Ayrıştırma ─────────────────────────────

/** Başlık normalizasyonu: csvToObjects ile aynı (küçük harf, alt çizgi). */
export const normalizeHeader = (h: string) =>
  h
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

/** Kendi şablonumuz (Etsy dışı satıcılar veya elle liste için). */
export const CLIENT_ORDER_TEMPLATE = [
  "order_id",
  "sale_date",
  "item_name",
  "variations",
  "sku",
  "quantity",
  "item_total",
  "currency",
  "ship_name",
  "ship_address1",
  "ship_address2",
  "ship_city",
  "ship_state",
  "ship_zipcode",
  "ship_country",
] as const;

const pick = (r: Record<string, string>, ...keys: string[]) => {
  for (const k of keys) {
    const v = r[k];
    if (v !== undefined && v.trim() !== "") return v.trim();
  }
  return null;
};

/** "$1,234.50", "1.234,50"? → yalnızca ABD biçimi desteklenir (Etsy US). Boş → null. */
export function parseMoney(v: string | null): number | null | "invalid" {
  if (v === null) return null;
  const s = v.replace(/[$€£\s]/g, "").replace(/,/g, "").replace(/^USD/i, "");
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : "invalid";
}

/**
 * Etsy tarihleri: "12/05/26" (AA/GG/YY), "12/05/2026", ISO "2026-12-05" veya
 * Excel seri günü (ör. 46361). Geçersiz → "invalid"; boş → null. Çıktı YYYY-MM-DD.
 */
export function parseSaleDate(v: string | null): string | null | "invalid" {
  if (v === null) return null;
  const s = v.trim();
  let y: number, m: number, d: number;
  let match: RegExpMatchArray | null;
  if ((match = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) {
    [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  } else if ((match = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/))) {
    [m, d, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (y < 100) y += 2000;
  } else if (/^\d{5}(\.\d+)?$/.test(s)) {
    // Excel seri tarihi (1900 sistemi): 25569 = 1970-01-01
    const ms = Math.round((Number(s) - 25569) * 86400000);
    const dt = new Date(ms);
    return dt.toISOString().slice(0, 10);
  } else return "invalid";
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return "invalid";
  return dt.toISOString().slice(0, 10);
}

export function detectSource(headers: string[]): ClientOrderSource | null {
  const h = new Set(headers.map(normalizeHeader));
  if (h.has("transaction_id") && h.has("item_name")) return "ETSY_ORDER_ITEMS";
  if (h.has("order_id") && (h.has("number_of_items") || h.has("order_total") || h.has("order_value"))) return "ETSY_ORDERS";
  if (h.has("order_id") && h.has("item_name")) return "MANUAL";
  return null;
}

export interface ParseResult {
  source: ClientOrderSource | null;
  rows: Omit<NewClientOrder, "clientId" | "uploadedBy" | "origin" | "status" | "trackingCode" | "teamNote" | "unitPrice" | "amountDue" | "priceRuleId" | "priceManual" | "sizeId" | "finish">[];
  errors: string[];
}

/**
 * Satır nesnelerini (başlıklar normalize edilmiş) müşteri siparişlerine çevirir.
 * Hatalı satır varsa hiçbir satır alınmaz (çağıran karar verir); hata listesi döner.
 */
export function parseClientOrderRows(objects: Record<string, string>[], headers: string[]): ParseResult {
  const source = detectSource(headers);
  if (!source)
    return {
      source: null,
      rows: [],
      errors: [
        "Dosya tanınmadı. Etsy'den “Order Items” (önerilen) veya “Orders” CSV'sini ya da portaldaki şablonu yükleyin. Başlık satırı değiştirilmemeli.",
      ],
    };
  const errors: string[] = [];
  const rows: ParseResult["rows"] = [];
  const seen = new Set<string>();
  objects.forEach((r, i) => {
    const line = i + 2;
    const orderId = pick(r, "order_id");
    const transactionId = source === "ETSY_ORDER_ITEMS" ? pick(r, "transaction_id") : null;
    const itemName = source === "ETSY_ORDERS" ? null : pick(r, "item_name", "title");
    if (!orderId) {
      errors.push(`Satır ${line}: Order ID boş.`);
      return;
    }
    const saleDate = parseSaleDate(pick(r, "sale_date", "order_date", "date"));
    if (saleDate === "invalid") errors.push(`Satır ${line}: Sale Date okunamadı (${pick(r, "sale_date")}).`);
    const shipped = parseSaleDate(pick(r, "date_shipped"));
    const total = parseMoney(pick(r, "item_total", "order_total", "order_value"));
    if (total === "invalid") errors.push(`Satır ${line}: tutar sayı değil.`);
    else if (total !== null && total < 0) errors.push(`Satır ${line}: tutar negatif olamaz.`);
    const qRaw = pick(r, "quantity", "number_of_items");
    const quantity = qRaw === null ? null : Number(qRaw);
    if (quantity !== null && (!Number.isInteger(quantity) || quantity <= 0)) errors.push(`Satır ${line}: adet pozitif tam sayı olmalı.`);
    const variations = pick(r, "variations");
    const dedupeKey = transactionId ? `T:${transactionId}` : source === "ETSY_ORDERS" ? `O:${orderId}` : `O:${orderId}:${itemName ?? ""}:${variations ?? ""}`;
    if (seen.has(dedupeKey)) {
      // Aynı dosyada tekrar eden satır: yok sayılır.
      return;
    }
    seen.add(dedupeKey);
    if (saleDate === "invalid" || total === "invalid" || (total !== null && total < 0) || (quantity !== null && (!Number.isInteger(quantity) || quantity <= 0))) return;
    rows.push({
      dedupeKey,
      sourceType: source,
      externalOrderId: orderId,
      transactionId,
      saleDate,
      itemName,
      variations,
      sku: pick(r, "sku"),
      quantity,
      itemTotal: total,
      currency: (pick(r, "currency") ?? "USD").toUpperCase().slice(0, 3),
      shipName: pick(r, "ship_name", "full_name", "buyer"),
      shipAddress1: pick(r, "ship_address1", "street_1"),
      shipAddress2: pick(r, "ship_address2", "street_2"),
      shipCity: pick(r, "ship_city"),
      shipState: pick(r, "ship_state"),
      shipZip: pick(r, "ship_zipcode", "ship_zip"),
      shipCountry: pick(r, "ship_country"),
      dateShipped: shipped === "invalid" ? null : shipped,
    });
  });
  return { source, rows, errors };
}

// ───────────────────────────── Özetler ─────────────────────────────

export interface MonthlyOrderSummary {
  month: string; // YYYY-MM
  orders: number;
  items: number;
  /** Dosyadaki tutarların toplamı; hiçbir satırda tutar yoksa null. */
  total: number | null;
  /** Fiyat listesine göre ödenecek toplam; fiyatlı satır yoksa null. */
  due: number | null;
  unpriced: number;
}

/** Sipariş dosyalarından aylık özet (iptaller hariç). Tutar yoksa 0 yazılmaz, null kalır. */
export function monthlyOrderSummary(
  orders: (Pick<ClientOrder, "saleDate" | "externalOrderId" | "quantity" | "itemTotal" | "status"> & { amountDue?: number | null })[],
): MonthlyOrderSummary[] {
  const map = new Map<string, { ids: Set<string>; items: number; total: number | null; due: number | null; unpriced: number }>();
  for (const o of orders) {
    if (!o.saleDate || o.status === "CANCELLED") continue;
    const k = o.saleDate.slice(0, 7);
    const e = map.get(k) ?? { ids: new Set<string>(), items: 0, total: null, due: null, unpriced: 0 };
    if (o.externalOrderId) e.ids.add(o.externalOrderId);
    e.items += o.quantity ?? 1;
    if (o.itemTotal !== null) e.total = Math.round(((e.total ?? 0) + o.itemTotal) * 100) / 100;
    if (o.amountDue === null || o.amountDue === undefined) e.unpriced++;
    else e.due = Math.round(((e.due ?? 0) + o.amountDue) * 100) / 100;
    map.set(k, e);
  }
  return [...map.entries()]
    .map(([month, e]) => ({ month, orders: e.ids.size, items: e.items, total: e.total, due: e.due, unpriced: e.unpriced }))
    .sort((a, b) => b.month.localeCompare(a.month));
}

export function statusCounts(orders: Pick<ClientOrder, "status">[]): Record<ClientOrderStatus, number> {
  const out = Object.fromEntries(CLIENT_ORDER_STATUSES.map((s) => [s, 0])) as Record<ClientOrderStatus, number>;
  for (const o of orders) out[o.status]++;
  return out;
}

/** "2026-11" → "2026-11-01" */
export function toPeriodMonth(v: string): string | null {
  const m = v.match(/^(\d{4})-(\d{2})$/);
  if (!m) return null;
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  return `${m[1]}-${m[2]}-01`;
}

export const formatMonth = (periodOrMonth: string) => {
  const [y, m] = periodOrMonth.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("tr-TR", { month: "long", year: "numeric", timeZone: "UTC" });
};

export const formatMoney = (v: number | null, currency = "USD") =>
  v === null ? "—" : v.toLocaleString("en-US", { style: "currency", currency: /^[A-Z]{3}$/.test(currency) ? currency : "USD" });
