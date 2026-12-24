import Link from "next/link";
import { logoutAction } from "@/app/actions/auth";
import { portalSwitchClientAction } from "@/app/actions/portal";
import { PortalNav } from "@/components/clients/portal-nav";
import { Notice } from "@/components/ui";
import { getPortal } from "@/lib/portal";
import { BRAND } from "@/lib/config/brand";

export const metadata = { title: { default: "Müşteri portalı", template: "%s · Müşteri portalı" } };

/** Müşteri portalı: ekip panelinden ayrı, sade kabuk. Erişim RLS ile müşterinin kendi kaydına sınırlıdır. */
export default async function PortalLayout({ children }: LayoutProps<"/portal">) {
  const portal = await getPortal();
  return (
    <div className="min-h-screen">
      <header className="bg-charcoal text-ivory">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div>
            <p className="font-serif text-xl leading-tight">Müşteri portalı</p>
            <p className="mt-0.5 text-xs text-mist">{portal.kind === "ok" ? portal.client.name : BRAND.name}</p>
          </div>
          {portal.kind === "ok" && <PortalNav />}
          <div className="flex items-center gap-3 text-xs text-mist">
            {portal.kind === "ok" && portal.clients.length > 1 && (
              <form action={portalSwitchClientAction} className="flex items-center gap-1">
                <select name="clientId" defaultValue={portal.client.id} className="rounded bg-charcoal-2 px-1 py-1 text-ivory" aria-label="Müşteri">
                  {portal.clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <button className="text-ivory hover:underline">Geç</button>
              </form>
            )}
            {portal.kind !== "local" && <span className="truncate">{portal.user.label}</span>}
            {portal.kind !== "local" && (
              <Link className="text-ivory hover:underline" href="/sifre-belirle">
                Şifremi değiştir
              </Link>
            )}
            <form action={logoutAction}>
              <button className="text-ivory hover:underline">Çıkış yap</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-8">
        {portal.kind === "local" ? (
          <Notice tone="amber" title="Müşteri portalı yalnızca Supabase modunda çalışır">
            Yerel (JSON) modda tek yönetici vardır. Müşteri verilerini panelde <Link className="underline" href="/clients">Müşteriler</Link> sayfasından yönetin.
          </Notice>
        ) : portal.kind === "none" ? (
          <Notice tone="amber" title="Bu hesap bir müşteri kaydına bağlı değil">
            Portal erişimi ekibimiz tarafından verilir. Ekip üyesiyseniz <Link className="underline" href="/">yönetim paneline dönün</Link>.
          </Notice>
        ) : (
          children
        )}
      </main>
    </div>
  );
}
