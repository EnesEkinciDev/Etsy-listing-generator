import Link from "next/link";
import { createClientAction } from "@/app/actions/clients";
import { PriceRulesCard } from "@/components/clients/price-rules";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Card, CardHeader, EmptyState, Field, Input, LinkButton, Notice, PageHeader, Textarea } from "@/components/ui";
import { getMemberAccess, requireModule } from "@/lib/auth/access";
import { hasPermission, isAdmin } from "@/lib/domain/access";
import { listApplications } from "@/lib/services/applications";
import { getRepository } from "@/lib/data";
import { formatMoney, statusCounts } from "@/lib/domain/client-orders";
import { dueSummary } from "@/lib/domain/client-pricing";

export const metadata = { title: "Müşteriler" };

export default async function ClientsPage() {
  await requireModule("clients");
  const access = await getMemberAccess();
  const repo = await getRepository();
  const [clients, orders, rules, sizes, pendingApps] = await Promise.all([
    repo.list("figureClients"),
    repo.list("clientOrders", { limit: 100_000 }),
    repo.list("clientPriceRules", { where: { clientId: null }, limit: 10_000 }),
    repo.listSizes(),
    isAdmin(access) ? listApplications(1000).then((l) => l.filter((a) => a.status === "PENDING" && a.kind === "PRODUCTION_CLIENT")).catch(() => []) : [],
  ]);
  const figureSizes = sizes.filter((s) => s.kind === "FIGURE_HEIGHT" && s.active).sort((a, b) => a.widthIn - b.widthIn);
  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader
        action={
          <LinkButton href="/client-orders" variant="secondary">
            Tüm siparişler
          </LinkButton>
        }
        title="Müşteriler"
        description="Üretim yaptığımız müşteriler: siparişlerini Etsy dosyasıyla ya da fiyat listesinden kendi portallarından girer ve ödeyecekleri tutarı görür; ekip üretim durumunu buradan günceller."
      />
      {pendingApps.length > 0 ? (
        <Notice tone="gold" title={`${pendingApps.length} yeni müşteri başvurusu bekliyor`}>
          <Link className="underline" href="/admin/basvurular">
            Başvuruları inceleyin
          </Link>
          ; onayladığınızda müşteri kaydı açılır ve portal daveti gider.
        </Notice>
      ) : isAdmin(access) && (
        <p className="text-sm text-muted">
          Yeni müşteriler <code>/basvuru</code> sayfasından başvurur; başvuruları{" "}
          <Link className="text-teal underline" href="/admin/basvurular">
            Başvurular
          </Link>{" "}
          sayfasında onaylarsınız.
        </p>
      )}
      <Card>
        <CardHeader title="Müşteriler" description={`${clients.length} müşteri`} />
        {clients.length === 0 ? (
          <EmptyState title="Henüz müşteri yok">Aşağıdan ilk müşteriyi ekleyin, ardından müşteri sayfasından portal girişi verin.</EmptyState>
        ) : (
          <table className="w-full text-sm" data-testid="clients">
            <thead className="bg-ivory-2 text-left text-[13px] text-muted">
              <tr>
                <th className="px-4 py-2">Müşteri</th>
                <th className="px-4 py-2">Etsy mağazası</th>
                <th className="px-4 py-2 text-right">Bekleyen</th>
                <th className="px-4 py-2 text-right">Hazırlanıyor</th>
                <th className="px-4 py-2 text-right">Gönderilen</th>
                <th className="px-4 py-2 text-right">Ödenecek (toplam)</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {clients.map((c) => {
                const own = orders.filter((o) => o.clientId === c.id);
                const s = statusCounts(own);
                const due = dueSummary(own);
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
                    <td className="px-4 py-2 text-right">{s.IN_PRODUCTION + s.PAINTING + s.PACKED}</td>
                    <td className="px-4 py-2 text-right">{s.SHIPPED + s.DELIVERED}</td>
                    <td className="px-4 py-2 text-right">
                      {formatMoney(due.total)}
                      {due.unpricedLines > 0 && <p className="text-[11px] text-warn">{due.unpricedLines} satır fiyatsız</p>}
                    </td>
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
      <PriceRulesCard
        clientId={null}
        rules={rules}
        sizes={figureSizes.map((s) => ({ id: s.id, label: s.label }))}
        canEdit={hasPermission(access, "price-management")}
        title="Varsayılan fiyat listesi"
        description={
          figureSizes.length
            ? "Tüm müşterilere uygulanır. Boy fiyatlarını en kolay “Fiyat & maliyet” sayfasından girersiniz; burada ürün adına (SKU/kelime) özel fiyat ekleyin. Müşteriye özel fiyat varsayılanın önüne geçer."
            : "Tüm müşterilere uygulanır. Bir müşteriye farklı fiyat vermek için müşteri sayfasından özel fiyat ekleyin; özel fiyat varsayılanın önüne geçer."
        }
      />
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
