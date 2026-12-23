import Link from "next/link";
import { clearPlatformDefaultAction } from "@/app/actions/platform";
import { Badge, Button, Card, CardHeader, PageHeader } from "@/components/ui";
import { listPlatformDefaults } from "@/lib/data/platform-defaults";
import type { PlatformDefaultKey, PlatformScope } from "@/lib/domain/platform-defaults";
import { requirePlatformAdmin } from "@/lib/services/applications";

const DEFAULT_ROWS: { key: PlatformDefaultKey; scope: PlatformScope; label: string; how: string; href: string }[] = [
  { key: "LISTING_PROMPT", scope: "WALLPAPER_POD", label: "AI ilan talimatı · duvar kâğıdı", how: "AI promptları sayfasında “platform varsayılanı yap”", href: "/prompts" },
  { key: "LISTING_PROMPT", scope: "FIGURE_3D", label: "AI ilan talimatı · 3D figür", how: "AI promptları sayfasında “platform varsayılanı yap”", href: "/prompts" },
  { key: "FEE_SCHEDULE", scope: "ALL", label: "Etsy ücret tablosu", how: "Ayarlar → Üretim & ücretler’de “platform varsayılanı yap”", href: "/settings/production" },
];

export const metadata = { title: "Ana ayarlar" };

/** Ana panel: bütün mağazalara yansıyan varsayılanlar. */
export default async function MainSettingsPage() {
  await requirePlatformAdmin();
  const defaults = await listPlatformDefaults();
  return (
    <div className="space-y-6">
      <PageHeader
        title="Ana ayarlar"
        description="Burada belirlediğiniz ayarlar, kendi değerini kaydetmemiş her mağazaya otomatik yansır. Mağaza kendi değerini kaydederse ona özel olur; istediğinde ana ayara döner."
      />
      <Card>
        <CardHeader title="Mağazalara yansıyan varsayılanlar" />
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
      <p className="text-sm text-muted">
        Etsy ve AI anahtarları mağazaya özeldir; mağazayı açıp{" "}
        <Link className="text-teal underline" href="/settings/integrations">
          Ayarlar → Entegrasyonlar
        </Link>{" "}
        sayfasından girilir.
      </p>
    </div>
  );
}
