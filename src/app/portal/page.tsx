import { EarningsTable, MonthlySummaryCard, OrderStats, OrdersTable } from "@/components/clients/tables";
import { Card, CardHeader, LinkButton, PageHeader } from "@/components/ui";
import { PortalOnboarding } from "@/components/clients/portal-onboarding";
import { onboardingSteps } from "@/lib/domain/client-applications";
import { getPortal, listPortalEarnings, listPortalOrders, listPortalPriceRules, listPortalSizes } from "@/lib/portal";

export const metadata = { title: "Özet" };

export default async function PortalHome() {
  const p = await getPortal();
  if (p.kind !== "ok") return null;
  const [orders, earnings, sizes, rules] = await Promise.all([listPortalOrders(p), listPortalEarnings(p), listPortalSizes(p), listPortalPriceRules(p)]);
  const steps = onboardingSteps({
    etsyShopName: p.client.etsyShopName,
    contactName: p.client.contactName ?? null,
    priceCount: rules.length,
    orderCount: orders.length,
    earningCount: earnings.length,
  });
  return (
    <div className="space-y-6">
      <PageHeader
        title={`Merhaba, ${p.client.name}`}
        description="Yüklediğiniz siparişlerin üretim durumunu ve aylık kazançlarınızı buradan takip edin."
        action={<LinkButton href="/portal/orders">Sipariş dosyası yükle</LinkButton>}
      />
      {!p.client.onboardedAt && <PortalOnboarding clientName={p.client.contactName ?? p.client.name} steps={steps} />}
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
