"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { activeNavHref, NAV_GROUPS } from "./nav";

export interface SidebarShop {
  id: string;
  name: string;
  businessType: "WALLPAPER_POD" | "FIGURE_3D";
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
  const groups = NAV_GROUPS[active?.businessType ?? "WALLPAPER_POD"];
  const currentHref = activeNavHref(
    groups.flatMap((g) => g.items.map((i) => i.href)).filter((h) => !hiddenNav.includes(h)),
    pathname,
  );
  return (
    <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col bg-charcoal text-ivory">
      <div className="px-5 pb-4 pt-6">
        <p className="font-serif text-2xl leading-tight">Vesper Fern</p>
        <p className="text-[11px] uppercase tracking-[0.2em] text-gold">Studio OS</p>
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
          {shops.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <p className="mt-1 px-1 text-[10px] text-gold">{active?.businessType === "FIGURE_3D" ? "3D baskı figür" : "Duvar kâğıdı POD"}</p>
        <noscript>
          <button className="mt-1 text-xs text-gold underline">Geç</button>
        </noscript>
      </form>
      <nav className="flex-1 space-y-3 overflow-y-auto px-2 pb-4" aria-label="Ana menü">
        {groups.map((group) => {
          const items = group.items.filter((item) => !hiddenNav.includes(item.href));
          if (items.length === 0) return null;
          return (
            <div key={group.title} data-nav-group={group.title}>
              {group.title !== "Başlangıç" && (
                <p className="mb-1 flex items-center gap-1.5 px-3 text-[10px] uppercase tracking-[0.15em] text-[#8d867a]">
                  {group.step !== undefined && (
                    <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-charcoal-2 text-[9px] text-gold">{group.step}</span>
                  )}
                  {group.title}
                </p>
              )}
              <div className="space-y-0.5">
                {items.map((item) => {
                  const current = item.href === currentHref;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      title={item.hint}
                      className={cn(
                        "flex items-center justify-between rounded-md px-3 py-1 text-sm transition",
                        current ? "bg-charcoal-2 text-ivory" : "text-[#cfc8ba] hover:bg-charcoal-2 hover:text-ivory",
                      )}
                      aria-current={current ? "page" : undefined}
                    >
                      <span className={cn(current && "border-l-2 border-gold pl-2")}>{item.label}</span>
                      {item.soon && <span className="text-[10px] text-[#8d867a]">Yakında</span>}
                      {!!badges[item.href] && (
                        <span className="rounded-full bg-gold px-1.5 text-[10px] font-semibold text-charcoal" aria-label={`${badges[item.href]} bekleyen`}>
                          {badges[item.href]}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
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
