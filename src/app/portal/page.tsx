import { EarningsTable, MonthlySummaryCard, OrderStats, OrdersTable } from "@/components/clients/tables";
import { Card, CardHeader, LinkButton, PageHeader } from "@/components/ui";
import { getPortal, listPortalEarnings, listPortalOrders, listPortalSizes } from "@/lib/portal";

export const metadata = { title: "Özet" };

export default async function PortalHome() {
  const p = await getPortal();
  if (p.kind !== "ok") return null;
  const [orders, earnings, sizes] = await Promise.all([listPortalOrders(p), listPortalEarnings(p), listPortalSizes(p)]);
  return (
    <div className="space-y-6">
      <PageHeader
        title={`Merhaba, ${p.client.name}`}
        description="Yüklediğiniz siparişlerin üretim durumunu ve aylık kazançlarınızı buradan takip edin."
        action={<LinkButton href="/portal/orders">Sipariş dosyası yükle</LinkButton>}
      />
      <OrderStats orders={orders} />
      <Card>
        <CardHeader title="Son siparişler" action={<LinkButton href="/portal/orders" variant="secondary">Tümü</LinkButton>} />
        <OrdersTable
          orders={orders.slice(0, 10)}
          sizeLabels={Object.fromEntries(sizes.map((s) => [s.id, s.label]))}
          emptyText={<>Etsy&apos;den indirdiğiniz sipariş dosyasını <b>Siparişler</b> sayfasından yükleyin.</>}
        />
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <MonthlySummaryCard orders={orders} />
        <Card>
          <CardHeader title="Aylık kazançlar" action={<LinkButton href="/portal/earnings" variant="secondary">Kazanç gir</LinkButton>} />
          <EarningsTable earnings={earnings.slice(0, 6)} showTeamFields />
        </Card>
      </div>
    </div>
  );
}
