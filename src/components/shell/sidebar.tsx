"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandMark } from "@/components/brand/brand-mark";
import { cn } from "@/lib/cn";
import { locateSection, visibleSections } from "./nav";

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
}) {
  const pathname = usePathname();
  const active = shops.find((s) => s.id === activeShopId);
  const ownShops = shops.filter((s) => s.own);
  const tenantShops = shops.filter((s) => !s.own);
  const type = active?.businessType ?? "WALLPAPER_POD";
  const sections = visibleSections(type, hiddenNav);
  const currentSection = locateSection(type, pathname, hiddenNav)?.section.key ?? null;
  return (
    <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col bg-charcoal text-ivory">
      <div className="px-5 pb-4 pt-6">
        <BrandMark size="md" />
      </div>
      <form action={switchShop} className="mx-3 mb-4 rounded-md bg-charcoal-2 px-2 py-2" data-testid="shop-switcher">
        <label htmlFor="shopId" className="block px-1 text-[10px] uppercase tracking-[0.15em] text-[#8d867a]">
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
        <p className="mt-1 px-1 text-[10px] text-gold">
          {active?.businessType === "FIGURE_3D" ? "3D baskı figür" : "Duvar kâğıdı POD"}
          {active && !active.own && " · müşteri mağazası"}
        </p>
        <noscript>
          <button className="mt-1 text-xs text-gold underline">Geç</button>
        </noscript>
      </form>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-4" aria-label="Ana menü">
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
                current ? "bg-charcoal-2 text-ivory" : "text-[#cfc8ba] hover:bg-charcoal-2 hover:text-ivory",
              )}
              aria-current={current ? "page" : undefined}
            >
              <span className={cn(current && "border-l-2 border-gold pl-2")}>{section.label}</span>
              {badge > 0 && (
                <span className="rounded-full bg-gold px-1.5 text-[10px] font-semibold text-charcoal" aria-label={`${badge} bekleyen`}>
                  {badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-charcoal-2 px-5 py-4 text-xs text-[#cfc8ba]">
        <p className="truncate">{userLabel}</p>
        <p className="mt-0.5 text-[#8d867a]">{mode === "local" ? "Yerel mod (JSON)" : "Supabase"}</p>
        <form action={logout}>
          <button className="mt-2 text-gold hover:underline">Çıkış yap</button>
        </form>
      </div>
    </aside>
  );
}
