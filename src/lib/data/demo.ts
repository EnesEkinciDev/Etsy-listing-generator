/**
 * DEMO veri üreticisi. Üretilen her kayıt origin = "DEMO" taşır; dashboard
 * bunları varsayılan olarak HARİÇ tutar ve dahil edildiğinde belirgin bir
 * uyarı bandı gösterir. Gerçek mağaza verisi gibi sunulmaz.
 */
import type { DailyShopMetric, Order } from "@/lib/domain/types";
import { addDays, toDateKey } from "@/lib/domain/metrics";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

export function generateDemoData(today: Date, days = 90, seed = 42) {
  const rand = rng(seed);
  const orders: Omit<Order, "id">[] = [];
  const metrics: DailyShopMetric[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = addDays(today, -i);
    const growth = 1 + (days - i) / days; // zamanla hafif artış
    const visits = Math.round((40 + rand() * 30) * growth);
    const fullOrders = rand() < 0.55 * growth * 0.6 ? 1 + (rand() < 0.2 ? 1 : 0) : 0;
    const sampleOrders = rand() < 0.35 ? 1 : 0;
    for (let k = 0; k < fullOrders; k++) {
      const rev = Math.round((90 + rand() * 140) * 100) / 100;
      orders.push({
        externalOrderId: `DEMO-${toDateKey(day)}-F${k}`,
        orderedAt: `${toDateKey(day)}T${String(10 + k).padStart(2, "0")}:00:00.000Z`,
        isSample: false,
        grossRevenue: rev,
        netRevenue: null,
        contributionProfit: Math.round(rev * (0.25 + rand() * 0.15) * 100) / 100,
        currency: "USD",
        origin: "DEMO",
      });
    }
    for (let k = 0; k < sampleOrders; k++) {
      orders.push({
        externalOrderId: `DEMO-${toDateKey(day)}-S${k}`,
        orderedAt: `${toDateKey(day)}T15:00:00.000Z`,
        isSample: true,
        grossRevenue: 7.5,
        netRevenue: null,
        contributionProfit: 1.2,
        currency: "USD",
        origin: "DEMO",
      });
    }
    const adSpend = Math.round(rand() * 6 * 100) / 100;
    metrics.push({
      date: toDateKey(day),
      visits,
      adSpend,
      adRevenue: Math.round(adSpend * (1 + rand() * 3) * 100) / 100,
      activeListings: 12 + Math.floor((days - i) / 15),
      origin: "DEMO",
    });
  }
  return { orders, metrics };
}
