import Link from "next/link";
import { ShopTable } from "@/components/platform/shop-table";
import { Badge, Card, CardHeader, EmptyState, LinkButton, PageHeader, Stat } from "@/components/ui";
import { getActiveShop } from "@/lib/data/shops";
import { APPLICATION_KIND_LABELS } from "@/lib/domain/client-applications";
import { listApplications, requirePlatformAdmin } from "@/lib/services/applications";
import { listPlatformShops } from "@/lib/services/platform";

export const metadata = { title: "Ajans özeti" };

/** Bilinmeyen tek bir değer toplamı da bilinmez yapar: eksik veri 0 sayılmaz. */
const total = (values: (number | null)[]) => (values.some((v) => v === null) ? null : (values as number[]).reduce((a, b) => a + b, 0));

/** Ana panelin ilk ekranı: ana panel yetkisi olan e-posta girişte buraya gelir. */
export default async function AgencyOverviewPage() {
  await requirePlatformAdmin();
  const [shopsOrNull, active, applications] = await Promise.all([listPlatformShops(), getActiveShop(), listApplications(1000).catch(() => null)]);
  const shops = shopsOrNull ?? [];
  const tenants = shops.filter((s) => !s.own);
  const pending = applications?.filter((a) => a.status === "PENDING") ?? null;
  return (
    <div className="space-y-6">
      <PageHeader
        title="Ajans özeti"
        description="Bütün mağazalar ve müşteriler tek ekranda. Bir mağazada çalışmak için panelini açın."
        action={<LinkButton href="/ana-panel/kullanicilar">Kullanıcı davet et</LinkButton>}
      />
      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4" data-testid="agency-stats">
        <Stat label="Mağaza" value={shops.length} sub={`${tenants.length} müşteri mağazası`} />
        <Stat label="Üretim müşterisi" value={total(shops.map((s) => s.clientCount)) ?? "—"} sub="Tüm mağazalar" />
        <Stat label="Açık müşteri siparişi" value={total(shops.map((s) => s.openOrderCount)) ?? "—"} sub="henüz kargolanmamış" />
        <Stat label="Bekleyen başvuru" value={pending?.length ?? "—"} />
      </section>
      <Card>
        <CardHeader
          title="Bekleyen başvurular"
          action={
            pending?.length ? (
              <LinkButton variant="secondary" href="/admin/basvurular">
                Başvuruları incele
              </LinkButton>
            ) : undefined
          }
        />
        {pending === null ? (
          <EmptyState title="Başvurular okunamadı" />
        ) : pending.length === 0 ? (
          <EmptyState title="Bekleyen başvuru yok">
            Tanıtım sayfasındaki{" "}
            <Link className="text-teal underline" href="/basvuru" target="_blank">
              başvuru formundan
            </Link>{" "}
            gelenler burada görünür.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {pending.slice(0, 5).map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 text-sm">
                <span className="font-medium">{a.contactName}</span>
                <span className="text-muted">{a.etsyShopName}</span>
                <Badge tone={a.kind === "STUDIO_USER" ? "teal" : "gold"}>{APPLICATION_KIND_LABELS[a.kind]}</Badge>
                <span className="ml-auto text-xs text-muted">{new Date(a.createdAt).toLocaleDateString("tr-TR")}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card>
        <CardHeader title="Mağazalar" />
        {shops.length === 0 ? <EmptyState title="Henüz mağaza yok" /> : <ShopTable rows={[...tenants, ...shops.filter((s) => s.own)]} activeId={active.id} />}
      </Card>
    </div>
  );
}
