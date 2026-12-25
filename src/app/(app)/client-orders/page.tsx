import { connection } from "next/server";
import { OrderUpdateForm } from "@/components/clients/order-update-form";
import { OrderStats, OrdersTable } from "@/components/clients/tables";
import { Button, Card, CardHeader, Field, Input, LinkButton, PageHeader, Select } from "@/components/ui";
import { getMemberAccess, requireModule } from "@/lib/auth/access";
import { getRepository } from "@/lib/data";
import { hasPermission } from "@/lib/domain/access";
import { CLIENT_ORDER_STATUS_LABELS, CLIENT_ORDER_STATUSES } from "@/lib/domain/client-orders";
import { filterClientOrders, ORDER_STATUS_FILTERS, parseOrderFilter } from "@/lib/domain/client-order-filter";
import { FIGURE_FINISHES, FINISH_LABELS } from "@/lib/domain/figures";

export const metadata = { title: "Müşteri siparişleri" };

export default async function ClientOrdersPage({ searchParams }: PageProps<"/client-orders">) {
  await connection();
  await requireModule("clients");
  const repo = await getRepository();
  const [clients, orders, sizes, access] = await Promise.all([
    repo.list("figureClients"),
    repo.list("clientOrders", { limit: 100_000 }),
    repo.listSizes(),
    getMemberAccess(),
  ]);
  const figureSizes = sizes.filter((s) => s.kind === "FIGURE_HEIGHT").sort((a, b) => a.widthIn - b.widthIn);
  const filter = parseOrderFilter(await searchParams);
  const shown = filterClientOrders(orders, filter);
  const clientNames = Object.fromEntries(clients.map((c) => [c.id, c.name]));
  const sizeLabels = Object.fromEntries(figureSizes.map((s) => [s.id, s.label]));
  const canPrice = hasPermission(access, "price-management");
  const filtered = filter.clientId || filter.status !== "ALL" || filter.sizeId || filter.finish || filter.q;

  return (
    <div className="max-w-7xl space-y-6">
      <PageHeader
        title="Müşteri siparişleri"
        description="Tüm müşterilerin portaldan girdiği ve yüklenen siparişler tek listede. Durumu satırdaki listeden seçin, kendiliğinden kaydedilir; müşteri portalında görür."
      />
      <OrderStats orders={shown} />
      <Card>
        <form method="get" className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-6" data-testid="order-filters">
          <Field label="Müşteri" htmlFor="f-client">
            <Select id="f-client" name="client" defaultValue={filter.clientId ?? ""}>
              <option value="">Tümü</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Durum" htmlFor="f-status">
            <Select id="f-status" name="status" defaultValue={filter.status}>
              {ORDER_STATUS_FILTERS.map((s) => (
                <option key={s} value={s}>
                  {s === "ALL" ? "Tümü" : s === "OPEN" ? "Açık (henüz kargolanmamış)" : CLIENT_ORDER_STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Boy" htmlFor="f-size">
            <Select id="f-size" name="size" defaultValue={filter.sizeId ?? ""}>
              <option value="">Tümü</option>
              {figureSizes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Bitiş" htmlFor="f-finish">
            <Select id="f-finish" name="finish" defaultValue={filter.finish ?? ""}>
              <option value="">Tümü</option>
              {FIGURE_FINISHES.map((f) => (
                <option key={f} value={f}>
                  {FINISH_LABELS[f]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Ara" htmlFor="f-q">
            <Input id="f-q" name="q" defaultValue={filter.q ?? ""} placeholder="Figür, sipariş no, alıcı" maxLength={100} />
          </Field>
          <div className="flex items-end gap-2">
            <Button type="submit">Filtrele</Button>
            {filtered && (
              <LinkButton href="/client-orders" variant="secondary">
                Temizle
              </LinkButton>
            )}
          </div>
        </form>
      </Card>
      <Card>
        <CardHeader
          title="Siparişler"
          description={`${shown.length} / ${orders.length} satır · en yeni üstte · durumlar: ${CLIENT_ORDER_STATUSES.filter((s) => s !== "CANCELLED").map((s) => CLIENT_ORDER_STATUS_LABELS[s]).join(" → ")}`}
        />
        <OrdersTable
          orders={shown}
          clients={clientNames}
          sizeLabels={sizeLabels}
          showAddress
          emptyText={filtered ? "Bu filtrelere uyan sipariş yok." : "Müşteriler portaldan sipariş girdiğinde ya da dosya yüklediğinde burada görünür."}
          renderActions={(o) => <OrderUpdateForm order={o} canPrice={canPrice} />}
        />
      </Card>
    </div>
  );
}
