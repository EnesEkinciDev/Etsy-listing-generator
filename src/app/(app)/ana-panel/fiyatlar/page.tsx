import { ShopPicker, SizePrices } from "@/components/figures/size-prices";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { getMemberAccessForShop } from "@/lib/auth/access";
import { getRepositoryForShop } from "@/lib/data";
import { getActiveShop, listShops } from "@/lib/data/shops";
import { requirePlatformAdmin } from "@/lib/services/applications";

export const metadata = { title: "Figür fiyatları" };

/** Ana panel: yetkili kişi, mağazanın paneline geçmeden her figür mağazasının fiyat ve maliyetlerini düzenler. */
export default async function AgencyPricesPage({ searchParams }: PageProps<"/ana-panel/fiyatlar">) {
  await requirePlatformAdmin();
  const [{ magaza }, shops, active] = await Promise.all([searchParams, listShops(), getActiveShop()]);
  const figureShops = shops.filter((s) => s.businessType === "FIGURE_3D");
  const shop = figureShops.find((s) => s.id === magaza) ?? figureShops.find((s) => s.id === active.id) ?? figureShops[0];
  const [repo, access] = shop ? await Promise.all([getRepositoryForShop(shop.id), getMemberAccessForShop(shop.id)]) : [null, null];
  return (
    <div className="space-y-6">
      <PageHeader
        title="Figür fiyatları"
        description={shop ? `${shop.name}: üretim, işçilik, ambalaj, kargo ve satış fiyatlarını boyasız ve boyalı için ayrı düzenleyin.` : undefined}
      />
      {!shop || !repo || !access ? (
        <Card>
          <EmptyState title="Henüz figür mağazası yok">Bir 3D figür mağazası açılınca fiyatları burada düzenlenir.</EmptyState>
        </Card>
      ) : (
        <>
          <ShopPicker shops={figureShops} activeId={shop.id} />
          <SizePrices shopId={shop.id} repo={repo} access={access} />
        </>
      )}
    </div>
  );
}
