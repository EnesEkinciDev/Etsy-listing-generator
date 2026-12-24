import { ShopTable } from "@/components/platform/shop-table";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { getActiveShop } from "@/lib/data/shops";
import { requirePlatformAdmin } from "@/lib/services/applications";
import { listPlatformShops } from "@/lib/services/platform";

export const metadata = { title: "Tüm mağazalar" };

/** Ana panel: tüm mağazalar ve tek tıkla panele giriş. */
export default async function AllShopsPage() {
  await requirePlatformAdmin();
  const [shops, active] = await Promise.all([listPlatformShops(), getActiveShop()]);
  const own = (shops ?? []).filter((s) => s.own);
  const tenants = (shops ?? []).filter((s) => !s.own);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Tüm mağazalar"
        description="“Paneli aç” ile mağazanın kullanıcı panelini sahip yetkisiyle açarsınız. Müşteri mağazasında yaptığınız her işlem kayda geçer."
      />
      <Card>
        <CardHeader title="Müşteri mağazaları" description={`${tenants.length} mağaza`} />
        {tenants.length === 0 ? (
          <EmptyState title="Henüz müşteri mağazası yok">Başvurusunu onayladığınız kişi mağazasını kurunca burada görünür.</EmptyState>
        ) : (
          <ShopTable rows={tenants} activeId={active.id} />
        )}
      </Card>
      {own.length > 0 && (
        <Card>
          <CardHeader title="Kendi mağazalarınız" description={`${own.length} mağaza`} />
          <ShopTable rows={own} activeId={active.id} />
        </Card>
      )}
    </div>
  );
}
