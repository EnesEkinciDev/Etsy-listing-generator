"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandMark } from "@/components/brand/brand-mark";
import { cn } from "@/lib/cn";
import { AGENCY_NAV, agencyHref, locateSection, visibleSections } from "./nav";

export interface SidebarShop {
  id: string;
  name: string;
  businessType: "WALLPAPER_POD" | "FIGURE_3D";
  /** false: platform yöneticisinin eriştiği müşteri mağazası. */
  own: boolean;
}

export function Sidebar({
  userLabel,
  mode,
  logout,
  shops,
  activeShopId,
  hiddenNav,
  switchShop,
  badges = {},
  agency = false,
}: {
  userLabel: string;
  mode: "local" | "supabase";
  logout: () => Promise<void>;
  shops: SidebarShop[];
  activeShopId: string;
  hiddenNav: string[];
  switchShop: (f: FormData) => Promise<void>;
  /** Menü adresi → sayı rozeti (ör. bekleyen başvurular). */
  badges?: Record<string, number>;
  /** Ana panel yetkisi: ajans menüsü gösterilir. */
  agency?: boolean;
}) {
  const pathname = usePathname();
  const active = shops.find((s) => s.id === activeShopId);
  const ownShops = shops.filter((s) => s.own);
  const tenantShops = shops.filter((s) => !s.own);
  const type = active?.businessType ?? "WALLPAPER_POD";
  const sections = visibleSections(type, hiddenNav);
  const currentAgency = agency ? agencyHref(pathname) : null;
  const currentSection = currentAgency ? null : (locateSection(type, pathname, hiddenNav)?.section.key ?? null);
  return (
    <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col bg-charcoal text-ivory">
      <div className="px-5 pb-4 pt-6">
        <BrandMark size="md" />
      </div>
      <div className="flex-1 overflow-y-auto pb-4">
        {agency && (
          <nav className="mb-5 space-y-0.5 px-2" aria-label="Ana panel" data-testid="agency-nav">
            <p className="px-3 pb-1 text-xs text-mist">Ana panel</p>
            {AGENCY_NAV.map((i) => {
              const current = i.href === currentAgency;
              return (
                <Link
                  key={i.href}
                  href={i.href}
                  title={i.hint}
                  className={cn(
                    "flex items-center justify-between rounded-md px-3 py-1.5 text-sm transition",
                    current ? "bg-charcoal-2 text-ivory" : "text-mist hover:bg-charcoal-2 hover:text-ivory",
                  )}
                  aria-current={current ? "page" : undefined}
                >
                  <span className={cn(current && "-ml-3 border-l-2 border-ivory pl-[10px]")}>{i.label}</span>
                  {!!badges[i.href] && (
                    <span className="rounded-full bg-gold px-1.5 text-[10px] font-semibold text-charcoal" aria-label={`${badges[i.href]} bekleyen`}>
                      {badges[i.href]}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        )}
        {agency && <p className="px-5 pb-1 text-xs text-mist">Kullanıcı paneli</p>}
        <form action={switchShop} className="mx-3 mb-4 rounded-md bg-charcoal-2 px-2 py-2" data-testid="shop-switcher">
          <label htmlFor="shopId" className="block px-1 text-xs text-mist">
            Mağaza
          </label>
          <select
            key={activeShopId}
            id="shopId"
            name="shopId"
            defaultValue={activeShopId}
            onChange={(e) => e.currentTarget.form?.requestSubmit()}
            className="mt-1 w-full rounded bg-charcoal px-1 py-1 text-sm text-ivory focus:outline-none"
          >
            {tenantShops.length === 0 ? (
              ownShops.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))
            ) : (
              <>
                <optgroup label="Mağazalarım">
                  {ownShops.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Müşteri mağazaları">
                  {tenantShops.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </optgroup>
              </>
            )}
          </select>
          <p className="mt-1 px-1 text-xs text-mist">
            {active?.businessType === "FIGURE_3D" ? "3D baskı figür" : "Duvar kâğıdı POD"}
            {active && !active.own && " · müşteri mağazası"}
          </p>
          <noscript>
            <button className="mt-1 text-xs text-ivory underline">Geç</button>
          </noscript>
        </form>
        <nav className="space-y-0.5 px-2" aria-label="Ana menü">
          {sections.map(({ section, items }) => {
            const current = section.key === currentSection;
            const badge = items.reduce((n, i) => n + (badges[i.href] ?? 0), 0);
            return (
              <Link
                key={section.key}
                href={items[0].href}
                title={section.hint}
                data-nav-section={section.key}
                className={cn(
                  "flex items-center justify-between rounded-md px-3 py-2 text-sm transition",
                  current ? "bg-charcoal-2 text-ivory" : "text-mist hover:bg-charcoal-2 hover:text-ivory",
                )}
                aria-current={current ? "page" : undefined}
              >
                <span className={cn(current && "-ml-3 border-l-2 border-ivory pl-[10px]")}>{section.label}</span>
                {badge > 0 && (
                  <span className="rounded-full bg-gold px-1.5 text-[10px] font-semibold text-charcoal" aria-label={`${badge} bekleyen`}>
                    {badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>
      <div className="border-t border-charcoal-2 px-5 py-4 text-xs text-mist">
        <p className="truncate">{userLabel}</p>
        <p className="mt-0.5 text-mist">{mode === "local" ? "Yerel mod (JSON)" : "Supabase"}</p>
        {mode === "supabase" && (
          <Link className="mt-2 block text-ivory hover:underline" href="/sifre-belirle">
            Şifremi değiştir
          </Link>
        )}
        <form action={logout}>
          <button className="mt-2 text-ivory hover:underline">Çıkış yap</button>
        </form>
      </div>
    </aside>
  );
}
