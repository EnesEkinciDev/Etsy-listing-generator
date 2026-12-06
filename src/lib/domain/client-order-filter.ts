/**
 * Yönetim → Müşteri siparişleri: tüm müşterilerin siparişleri için filtre.
 * Saf mantık; URL arama parametrelerinden okunur.
 */
import { CLIENT_ORDER_STATUSES, type ClientOrder, type ClientOrderStatus } from "./client-orders";
import { FIGURE_FINISHES, type FigureFinish } from "./figures";

export const ORDER_STATUS_FILTERS = ["ALL", "OPEN", ...CLIENT_ORDER_STATUSES] as const;
export type OrderStatusFilter = (typeof ORDER_STATUS_FILTERS)[number];

export interface ClientOrderFilter {
  clientId: string | null;
  status: OrderStatusFilter;
  sizeId: string | null;
  finish: FigureFinish | null;
  q: string | null;
}

const one = (v: string | string[] | undefined) => {
  const s = (Array.isArray(v) ? v[0] : v)?.trim();
  return s ? s : null;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseOrderFilter(sp: Record<string, string | string[] | undefined>): ClientOrderFilter {
  const client = one(sp.client);
  const size = one(sp.size);
  const status = one(sp.status);
  const finish = one(sp.finish);
  return {
    clientId: client && UUID.test(client) ? client : null,
    sizeId: size && UUID.test(size) ? size : null,
    status: (ORDER_STATUS_FILTERS as readonly string[]).includes(status ?? "") ? (status as OrderStatusFilter) : "ALL",
    finish: (FIGURE_FINISHES as readonly string[]).includes(finish ?? "") ? (finish as FigureFinish) : null,
    q: one(sp.q)?.slice(0, 100) ?? null,
  };
}

const OPEN: ClientOrderStatus[] = ["RECEIVED", "IN_PRODUCTION"];

/** Filtreler ve en yeni sipariş üstte olacak şekilde sıralar (giriş tarihi, sonra satış tarihi). */
export function filterClientOrders<O extends ClientOrder>(orders: O[], f: ClientOrderFilter): O[] {
  const q = f.q?.toLocaleLowerCase("tr") ?? null;
  return orders
    .filter((o) => {
      if (f.clientId && o.clientId !== f.clientId) return false;
      if (f.status === "OPEN" ? !OPEN.includes(o.status) : f.status !== "ALL" && o.status !== f.status) return false;
      if (f.sizeId && o.sizeId !== f.sizeId) return false;
      if (f.finish && o.finish !== f.finish) return false;
      if (q) {
        const hay = [o.itemName, o.variations, o.sku, o.externalOrderId, o.shipName, o.trackingCode].filter(Boolean).join(" ").toLocaleLowerCase("tr");
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || (b.saleDate ?? "").localeCompare(a.saleDate ?? ""));
}
