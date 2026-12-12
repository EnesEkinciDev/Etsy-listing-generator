import { redirect } from "next/navigation";
import { connection } from "next/server";
import { switchShopAction } from "@/app/actions/shops";
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { BUSINESS_TYPE_LABELS } from "@/lib/domain/shops";
import { getActiveShop } from "@/lib/data/shops";
import { listPlatformShops, type PlatformShop } from "@/lib/services/platform";
import { clearPlatformDefaultAction } from "@/app/actions/platform";
import { listPlatformDefaults } from "@/lib/data/platform-defaults";
import type { PlatformDefaultKey, PlatformScope } from "@/lib/domain/platform-defaults";
import Link from "next/link";

const DEFAULT_ROWS: { key: PlatformDefaultKey; scope: PlatformScope; label: string; how: string; href: string }[] = [
  { key: "LISTING_PROMPT", scope: "WALLPAPER_POD", label: "AI ilan talimatı · duvar kâğıdı", how: "AI promptları sayfasında “platform varsayılanı yap”", href: "/prompts" },
  { key: "LISTING_PROMPT", scope: "FIGURE_3D", label: "AI ilan talimatı · 3D figür", how: "AI promptları sayfasında “platform varsayılanı yap”", href: "/prompts" },
  { key: "FEE_SCHEDULE", scope: "ALL", label: "Etsy ücret tablosu", how: "Ayarlar → Üretim & ücretler’de “platform varsayılanı yap”", href: "/settings/production" },
];

export const metadata = { title: "Tüm mağazalar" };

/** Platform yöneticisi: tüm kiracı mağazalar ve tek tıkla panele giriş. */
export default async function PlatformPage() {
  await connection();
  const [shops, active, defaults] = await Promise.all([listPlatformShops(), getActiveShop(), listPlatformDefaults()]);
  if (!shops) redirect("/erisim-yok");
  const own = shops.filter((s) => s.own);
  const tenants = shops.filter((s) => !s.own);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Tüm mağazalar"
        description="Platformdaki her mağaza. Bir sorun olduğunda “Paneli aç” ile müşterinin panelini sahip yetkisiyle açarsınız; yaptığınız her işlem kayda geçer."
      />
      <Card>
        <CardHeader
          title="Ana ayarlar"
          description="Burada belirlediğiniz ayarlar, kendi değerini kaydetmemiş her mağazaya otomatik yansır. Mağaza kendi değerini kaydederse ona özel olur ve istediğinde platform varsayılanına döner."
        />
        <table className="w-full text-sm" data-testid="platform-defaults">
          <tbody className="divide-y divide-line">
            {DEFAULT_ROWS.map((r) => {
              const d = defaults.find((x) => x.key === r.key && x.scope === r.scope);
              return (
                <tr key={`${r.key}:${r.scope}`}>
                  <td className="px-5 py-2 font-medium">{r.label}</td>
                  <td className="px-5 py-2">
                    {d ? <Badge tone="teal">Ayarlandı</Badge> : <Badge>Sistem varsayılanı</Badge>}
                    {d && <span className="ml-2 text-xs text-muted">{`${d.updatedBy ?? "—"}, ${new Date(d.updatedAt).toLocaleString("tr-TR")}`}</span>}
                  </td>
                  <td className="px-5 py-2 text-xs text-muted">
                    <Link href={r.href} className="text-teal hover:underline">
                      {r.how}
                    </Link>
                  </td>
                  <td className="px-5 py-2 text-right">
                    {d && (
                      <form action={clearPlatformDefaultAction}>
                        <input type="hidden" name="key" value={r.key} />
                        <input type="hidden" name="scope" value={r.scope} />
                        <Button variant="ghost" className="text-xs text-burgundy">
                          Kaldır
                        </Button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      <Card>
        <CardHeader title="Müşteri mağazaları" description={`${tenants.length} mağaza`} />
        {tenants.length === 0 ? (
          <EmptyState title="Henüz müşteri mağazası yok">Başvuruları onayladığınız kişiler kendi mağazalarını kurunca burada görünür.</EmptyState>
        ) : (
          <ShopTable rows={tenants} activeId={active.id} />
        )}
      </Card>
      <Card>
        <CardHeader title="Kendi mağazalarınız" description={`${own.length} mağaza`} />
        <ShopTable rows={own} activeId={active.id} />
      </Card>
    </div>
  );
}

function ShopTable({ rows, activeId }: { rows: PlatformShop[]; activeId: string }) {
  return (
    <table className="w-full text-sm" data-testid="platform-shops">
      <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
        <tr>
          <th className="px-5 py-2">Mağaza</th>
          <th className="px-5 py-2">İş modeli</th>
          <th className="px-5 py-2">Sahip</th>
          <th className="px-5 py-2 text-right">Ürün</th>
          <th className="px-5 py-2 text-right">Müşteri</th>
          <th className="px-5 py-2">Açıldı</th>
          <th className="px-5 py-2" />
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {rows.map((s) => (
          <tr key={s.id}>
            <td className="px-5 py-2 font-medium">
              {s.name} {s.id === activeId && <Badge tone="teal">Açık</Badge>}
            </td>
            <td className="px-5 py-2 text-xs text-muted">{BUSINESS_TYPE_LABELS[s.businessType]}</td>
            <td className="px-5 py-2 text-xs">{s.owners.join(", ") || "—"}</td>
            <td className="px-5 py-2 text-right">{s.productCount ?? "—"}</td>
            <td className="px-5 py-2 text-right">{s.clientCount ?? "—"}</td>
            <td className="px-5 py-2 text-xs text-muted">{s.createdAt && new Date(s.createdAt).getTime() > 0 ? new Date(s.createdAt).toLocaleDateString("tr-TR") : "—"}</td>
            <td className="px-5 py-2 text-right">
              {s.id !== activeId && (
                <form action={switchShopAction}>
                  <input type="hidden" name="shopId" value={s.id} />
                  <Button variant="secondary" className="text-xs">
                    Paneli aç
                  </Button>
                </form>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
