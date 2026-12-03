/**
 * Dashboard metrik hesapları (spec §2, §6).
 * - 7/30/90 günlük hareketli ortalamalar.
 * - Numune siparişleri tam boy siparişlerden ayrı.
 * - Veri yoksa null döner; sıfır uydurulmaz.
 */
import type { DailyShopMetric, Order } from "./types";

export const toDateKey = (d: Date) => d.toISOString().slice(0, 10);

export function addDays(date: Date, days: number) {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

/** [from, to] kapalı aralığındaki gün anahtarları. */
export function dayRange(to: Date, days: number): string[] {
  return Array.from({ length: days }, (_, i) => toDateKey(addDays(to, -(days - 1 - i))));
}

export interface OrderWindowStats {
  days: number;
  totalOrders: number;
  fullSizeOrders: number;
  sampleOrders: number;
  /** Tam boy siparişlerin günlük ortalaması. */
  avgDailyFullSize: number;
  avgDailyAll: number;
  revenue: number;
  /** Katkı kârı bilinmeyen sipariş varsa null. */
  contributionProfit: number | null;
  ordersMissingProfit: number;
  averageOrderValue: number | null;
}

export function orderWindow(orders: Order[], today: Date, days: number): OrderWindowStats {
  const keys = new Set(dayRange(today, days));
  const inWindow = orders.filter((o) => keys.has(o.orderedAt.slice(0, 10)));
  const full = inWindow.filter((o) => !o.isSample);
  const samples = inWindow.filter((o) => o.isSample);
  const revenue = inWindow.reduce((s, o) => s + o.grossRevenue, 0);
  const missingProfit = inWindow.filter((o) => o.contributionProfit === null).length;
  const profit = missingProfit > 0 ? null : inWindow.reduce((s, o) => s + (o.contributionProfit ?? 0), 0);
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return {
    days,
    totalOrders: inWindow.length,
    fullSizeOrders: full.length,
    sampleOrders: samples.length,
    avgDailyFullSize: r2(full.length / days),
    avgDailyAll: r2(inWindow.length / days),
    revenue: r2(revenue),
    contributionProfit: profit === null ? null : r2(profit),
    ordersMissingProfit: missingProfit,
    averageOrderValue: inWindow.length ? r2(revenue / inWindow.length) : null,
  };
}

export interface TrafficStats {
  visits: number | null;
  conversionRatePct: number | null;
  adSpend: number | null;
  adRevenue: number | null;
  roas: number | null;
  daysWithData: number;
}

export function trafficWindow(metrics: DailyShopMetric[], orders: Order[], today: Date, days: number): TrafficStats {
  const keys = new Set(dayRange(today, days));
  const m = metrics.filter((x) => keys.has(x.date));
  const withVisits = m.filter((x) => x.visits !== null);
  const visits = withVisits.length ? withVisits.reduce((s, x) => s + (x.visits ?? 0), 0) : null;
  // Dönüşüm yalnızca ziyaret verisi olan günlerin siparişleriyle hesaplanır.
  const visitDays = new Set(withVisits.map((x) => x.date));
  const ordersOnVisitDays = orders.filter((o) => visitDays.has(o.orderedAt.slice(0, 10))).length;
  const spendRows = m.filter((x) => x.adSpend !== null);
  const adSpend = spendRows.length ? spendRows.reduce((s, x) => s + (x.adSpend ?? 0), 0) : null;
  const revRows = m.filter((x) => x.adRevenue !== null);
  const adRevenue = revRows.length ? revRows.reduce((s, x) => s + (x.adRevenue ?? 0), 0) : null;
  return {
    visits,
    conversionRatePct: visits && visits > 0 ? Math.round((ordersOnVisitDays / visits) * 10000) / 100 : null,
    adSpend,
    adRevenue,
    roas: adSpend && adSpend > 0 && adRevenue !== null ? Math.round((adRevenue / adSpend) * 100) / 100 : null,
    daysWithData: m.length,
  };
}

/** Günlük sipariş serisi + 7 günlük hareketli ortalama (grafik için). */
export function dailySeries(orders: Order[], today: Date, days: number) {
  const keys = dayRange(today, days + 6);
  const counts = new Map<string, { full: number; sample: number }>();
  for (const k of keys) counts.set(k, { full: 0, sample: 0 });
  for (const o of orders) {
    const c = counts.get(o.orderedAt.slice(0, 10));
    if (!c) continue;
    if (o.isSample) c.sample++;
    else c.full++;
  }
  const arr = keys.map((k) => ({ date: k, ...counts.get(k)! }));
  return arr.slice(6).map((row, i) => {
    const window = arr.slice(i, i + 7);
    const ma7 = window.reduce((s, x) => s + x.full, 0) / 7;
    return { ...row, ma7: Math.round(ma7 * 100) / 100 };
  });
}

/** Hedef ile 30 günlük tam boy ortalaması arasındaki fark. */
export function targetGap(avgDaily: number, target: number) {
  return { target, actual: avgDaily, gap: Math.round((target - avgDaily) * 100) / 100, reached: avgDaily >= target };
}
