import Link from "next/link";
import type { ReactNode } from "react";
import { FINISH_LABELS } from "@/lib/domain/figures";
import { Badge, Card, CardHeader, EmptyState, Stat } from "@/components/ui";
import { dueSummary } from "@/lib/domain/client-pricing";
import {
  CLIENT_ORDER_SOURCE_LABELS,
  CLIENT_ORDER_STATUS_LABELS,
  CLIENT_ORDER_STATUSES,
  formatMoney,
  formatMonth,
  monthlyOrderSummary,
  orderProgress,
  statusCounts,
  type ClientEarning,
  type ClientOrder,
  type ClientOrderStatus,
} from "@/lib/domain/client-orders";

const STATUS_TONE: Record<ClientOrderStatus, "neutral" | "amber" | "teal" | "green" | "burgundy"> = {
  RECEIVED: "neutral",
  IN_PRODUCTION: "amber",
  PAINTING: "amber",
  PACKED: "teal",
  SHIPPED: "green",
  DELIVERED: "green",
  CANCELLED: "burgundy",
};

export function OrderStatusBadge({ status }: { status: ClientOrderStatus }) {
  return <Badge tone={STATUS_TONE[status]}>{CLIENT_ORDER_STATUS_LABELS[status]}</Badge>;
}

/** Siparişin hangi adımda olduğunu gösteren çubuk. İptalde gösterilmez. */
export function OrderProgress({ order }: { order: Pick<ClientOrder, "status" | "finish"> }) {
  const p = orderProgress(order);
  if (!p) return null;
  const next = p.steps[p.index + 1];
  return (
    <div className="mt-1.5 w-40" data-testid="order-progress">
      <div className="flex gap-0.5" aria-hidden>
        {p.steps.map((s, i) => (
          <span key={s} className={`h-1 flex-1 rounded-sm ${i <= p.index ? "bg-charcoal" : "bg-line"}`} />
        ))}
      </div>
      <p className="mt-1 text-[11px] text-muted">
        Adım {p.index + 1}/{p.steps.length}
        {next && ` · sırada: ${CLIENT_ORDER_STATUS_LABELS[next]}`}
      </p>
    </div>
  );
}

export function OrderStats({ orders }: { orders: ClientOrder[] }) {
  const c = statusCounts(orders);
  const due = dueSummary(orders);
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
      <Stat
        label="Ödenecek toplam"
        value={formatMoney(due.total)}
        sub={due.unpricedLines ? `${due.unpricedLines} satır fiyat bekliyor` : "iptaller hariç"}
      />
      {CLIENT_ORDER_STATUSES.map((s) => (
        <Stat key={s} label={CLIENT_ORDER_STATUS_LABELS[s]} value={c[s]} tone={s === "CANCELLED" ? "muted" : undefined} />
      ))}
    </div>
  );
}

/**
 * Sipariş tablosu. `renderActions` verilirse (ekip tarafı) durum rozeti yerine
 * durum seçimi ve takip formu gösterilir. `showAddress` tam teslimat adresini açar (üretim/kargo için).
 */
export function OrdersTable({
  orders,
  renderActions,
  showAddress = false,
  emptyText,
  sizeLabels = {},
  clients,
}: {
  orders: ClientOrder[];
  renderActions?: (o: ClientOrder) => ReactNode;
  showAddress?: boolean;
  emptyText: ReactNode;
  /** Boy kimliği → etiket (boyutlu siparişlerde ürün altında gösterilir). */
  sizeLabels?: Record<string, string>;
  /** Verilirse (tüm müşterilerin siparişleri) müşteri sütunu gösterilir: kimlik → ad. */
  clients?: Record<string, string>;
}) {
  if (orders.length === 0) return <EmptyState title="Henüz sipariş yok">{emptyText}</EmptyState>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" data-testid="client-orders">
        <thead className="bg-ivory-2 text-left text-[13px] text-muted">
          <tr>
            <th className="px-4 py-2">Tarih</th>
            {clients && <th className="px-4 py-2">Müşteri</th>}
            <th className="px-4 py-2">Sipariş</th>
            <th className="px-4 py-2">Ürün</th>
            <th className="px-4 py-2 text-right">Adet</th>
            <th className="px-4 py-2 text-right">Etsy tutarı</th>
            <th className="px-4 py-2 text-right">Ödenecek</th>
            <th className="px-4 py-2">Alıcı / teslimat</th>
            <th className="px-4 py-2">Durum</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {orders.map((o) => (
            <tr key={o.id} className="align-top" data-order={o.externalOrderId ?? ""}>
              <td className="whitespace-nowrap px-4 py-2">{o.saleDate ?? "—"}</td>
              {clients && (
                <td className="px-4 py-2 font-medium">
                  <Link className="hover:underline" href={`/clients/${o.clientId}`}>
                    {clients[o.clientId] ?? "—"}
                  </Link>
                </td>
              )}
              <td className="px-4 py-2">
                <span className="font-mono text-xs">{o.externalOrderId ?? "—"}</span>
                <p className="text-[11px] text-muted">{CLIENT_ORDER_SOURCE_LABELS[o.sourceType]}</p>
              </td>
              <td className="max-w-xs px-4 py-2">
                <p>{o.itemName ?? <span className="text-muted">(Orders dosyası: ürün adı yok)</span>}</p>
                {(o.sizeId || o.finish) && (
                  <p className="mt-0.5 flex flex-wrap gap-1">
                    {o.sizeId && <Badge tone="teal">{sizeLabels[o.sizeId] ?? "Boy"}</Badge>}
                    {o.finish && <Badge>{FINISH_LABELS[o.finish]}</Badge>}
                  </p>
                )}
                {o.variations && <p className="text-xs text-muted">{o.variations}</p>}
                {o.sku && <p className="font-mono text-[11px] text-muted">{o.sku}</p>}
              </td>
              <td className="px-4 py-2 text-right">{o.quantity ?? "—"}</td>
              <td className="whitespace-nowrap px-4 py-2 text-right text-muted">{formatMoney(o.itemTotal, o.currency)}</td>
              <td className="whitespace-nowrap px-4 py-2 text-right" data-due>
                {o.amountDue === null ? (
                  <Badge tone="amber">Fiyat bekleniyor</Badge>
                ) : (
                  <>
                    <span className="font-medium">{formatMoney(o.amountDue, o.currency)}</span>
                    <p className="text-[11px] text-muted">
                      {o.priceManual ? "elle girildi" : o.unitPrice !== null ? `${o.quantity ?? 1} × ${formatMoney(o.unitPrice, o.currency)}` : ""}
                    </p>
                  </>
                )}
              </td>
              <td className="px-4 py-2 text-xs">
                <p>{o.shipName ?? "—"}</p>
                {showAddress ? (
                  <p className="text-muted">
                    {[o.shipAddress1, o.shipAddress2, o.shipCity, o.shipState, o.shipZip, o.shipCountry].filter(Boolean).join(", ") || "—"}
                  </p>
                ) : (
                  <p className="text-muted">{[o.shipCity, o.shipState, o.shipCountry].filter(Boolean).join(", ")}</p>
                )}
              </td>
              <td className="px-4 py-2">
                {!renderActions && <OrderStatusBadge status={o.status} />}
                {renderActions?.(o)}
                <OrderProgress order={o} />
                {o.trackingCode && <p className="mt-1 font-mono text-[11px]">Takip: {o.trackingCode}</p>}
                {o.teamNote && <p className="mt-1 text-xs text-muted">{o.teamNote}</p>}
                {o.dateShipped && <p className="mt-1 text-[11px] text-muted">Etsy kargo tarihi: {o.dateShipped}</p>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function MonthlySummaryCard({ orders }: { orders: ClientOrder[] }) {
  const months = monthlyOrderSummary(orders);
  return (
    <Card>
      <CardHeader
        title="Aylık sipariş özeti"
        description="İptaller hariç. “Ödenecek” fiyat listesine göre üretim bedelidir; “Etsy tutarı” dosyadaki satış tutarıdır (Etsy ücretleri düşülmemiş)."
      />
      {months.length === 0 ? (
        <p className="px-5 py-4 text-sm text-muted">Sipariş yüklenince burada aylık toplamlar görünür.</p>
      ) : (
        <table className="w-full text-sm">
          <thead className="bg-ivory-2 text-left text-[13px] text-muted">
            <tr>
              <th className="px-4 py-2">Ay</th>
              <th className="px-4 py-2 text-right">Sipariş</th>
              <th className="px-4 py-2 text-right">Ürün adedi</th>
              <th className="px-4 py-2 text-right">Etsy tutarı</th>
              <th className="px-4 py-2 text-right">Ödenecek</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {months.map((m) => (
              <tr key={m.month}>
                <td className="px-4 py-2 capitalize">{formatMonth(m.month)}</td>
                <td className="px-4 py-2 text-right">{m.orders}</td>
                <td className="px-4 py-2 text-right">{m.items}</td>
                <td className="px-4 py-2 text-right text-muted">{formatMoney(m.total)}</td>
                <td className="px-4 py-2 text-right font-medium">
                  {formatMoney(m.due)}
                  {m.unpriced > 0 && <p className="text-[11px] font-normal text-warn">{m.unpriced} satır fiyatsız</p>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

export function EarningsTable({ earnings, showTeamFields }: { earnings: ClientEarning[]; showTeamFields: boolean }) {
  if (earnings.length === 0) return <p className="px-5 py-4 text-sm text-muted">Henüz kazanç girilmedi.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" data-testid="client-earnings">
        <thead className="bg-ivory-2 text-left text-[13px] text-muted">
          <tr>
            <th className="px-4 py-2">Ay</th>
            <th className="px-4 py-2 text-right">Brüt satış</th>
            <th className="px-4 py-2 text-right">Etsy ücretleri</th>
            <th className="px-4 py-2 text-right">Reklam</th>
            <th className="px-4 py-2 text-right">Net kazanç</th>
            <th className="px-4 py-2 text-right">Üretim payı</th>
            <th className="px-4 py-2">Not</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {earnings.map((e) => (
            <tr key={e.id}>
              <td className="px-4 py-2 capitalize">{formatMonth(e.periodMonth)}</td>
              <td className="px-4 py-2 text-right">{formatMoney(e.grossSales, e.currency)}</td>
              <td className="px-4 py-2 text-right">{formatMoney(e.etsyFees, e.currency)}</td>
              <td className="px-4 py-2 text-right">{formatMoney(e.adSpend, e.currency)}</td>
              <td className="px-4 py-2 text-right font-medium">{formatMoney(e.netEarnings, e.currency)}</td>
              <td className="px-4 py-2 text-right">{formatMoney(e.ourShare, e.currency)}</td>
              <td className="px-4 py-2 text-xs text-muted">
                {e.clientNote && <p>Müşteri: {e.clientNote}</p>}
                {showTeamFields && e.teamNote && <p>Ekip: {e.teamNote}</p>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
