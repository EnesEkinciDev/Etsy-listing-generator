import Link from "next/link";
import { createClientAction } from "@/app/actions/clients";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Card, CardHeader, EmptyState, Field, Input, LinkButton, Notice, PageHeader, Textarea } from "@/components/ui";
import { requireModule } from "@/lib/auth/access";
import { getRepository } from "@/lib/data";
import { getActiveShop } from "@/lib/data/shops";
import { statusCounts } from "@/lib/domain/client-orders";

export const metadata = { title: "3D müşterileri" };

export default async function ClientsPage() {
  await requireModule("clients");
  const shop = await getActiveShop();
  if (shop.businessType !== "FIGURE_3D") {
    return (
      <div className="max-w-3xl">
        <PageHeader title="3D müşterileri" />
        <Notice tone="amber" title="Bu bölüm 3D figür mağazasına ait">
          3D baskı yaptığımız müşteriler figür mağazasında (ör. MinorDeitiesUS) yönetilir. Sol menüdeki mağaza seçicisinden geçin.
        </Notice>
      </div>
    );
  }
  const repo = await getRepository();
  const [clients, orders] = await Promise.all([repo.list("figureClients"), repo.list("clientOrders", { limit: 100_000 })]);
  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader
        title="3D müşterileri"
        description="3D baskı yaptığımız müşteriler: siparişlerini Etsy dosyasıyla kendi portallarından yükler, aylık kazançlarını girer; ekip üretim durumunu buradan günceller."
      />
      <Card>
        <CardHeader title="Müşteriler" description={`${clients.length} müşteri`} />
        {clients.length === 0 ? (
          <EmptyState title="Henüz müşteri yok">Aşağıdan ilk müşteriyi ekleyin, ardından müşteri sayfasından portal girişi verin.</EmptyState>
        ) : (
          <table className="w-full text-sm" data-testid="clients">
            <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
              <tr>
                <th className="px-4 py-2">Müşteri</th>
                <th className="px-4 py-2">Etsy mağazası</th>
                <th className="px-4 py-2 text-right">Bekleyen</th>
                <th className="px-4 py-2 text-right">Üretimde</th>
                <th className="px-4 py-2 text-right">Kargolandı</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {clients.map((c) => {
                const s = statusCounts(orders.filter((o) => o.clientId === c.id));
                return (
                  <tr key={c.id} data-client={c.name}>
                    <td className="px-4 py-2 font-medium">
                      <Link className="hover:underline" href={`/clients/${c.id}`}>
                        {c.name}
                      </Link>{" "}
                      {!c.active && <Badge>Pasif</Badge>}
                    </td>
                    <td className="px-4 py-2">{c.etsyShopName ?? "—"}</td>
                    <td className="px-4 py-2 text-right">{s.RECEIVED}</td>
                    <td className="px-4 py-2 text-right">{s.IN_PRODUCTION}</td>
                    <td className="px-4 py-2 text-right">{s.SHIPPED}</td>
                    <td className="px-4 py-2 text-right">
                      <LinkButton href={`/clients/${c.id}`} variant="secondary" className="text-xs">
                        Aç
                      </LinkButton>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
      <Card>
        <CardHeader title="Müşteri ekle" />
        <div className="p-5">
          <ActionForm action={createClientAction} submitLabel="Müşteriyi ekle">
            <Field label="Müşteri adı" htmlFor="client-name">
              <Input id="client-name" name="name" required maxLength={120} />
            </Field>
            <Field label="İletişim e-postası" htmlFor="client-email" hint="Bilgi amaçlı. Portal girişi müşteri sayfasından verilir.">
              <Input id="client-email" name="contactEmail" type="email" maxLength={254} />
            </Field>
            <Field label="Etsy mağaza adı" htmlFor="client-shop">
              <Input id="client-shop" name="etsyShopName" maxLength={120} />
            </Field>
            <Field label="Not" htmlFor="client-notes">
              <Textarea id="client-notes" name="notes" rows={2} maxLength={2000} />
            </Field>
          </ActionForm>
        </div>
      </Card>
    </div>
  );
}
