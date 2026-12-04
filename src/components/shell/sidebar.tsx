"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { NAV } from "./nav";

export function Sidebar({ userLabel, mode, logout }: { userLabel: string; mode: "local" | "supabase"; logout: () => Promise<void> }) {
  const pathname = usePathname();
  return (
    <aside className="flex w-60 shrink-0 flex-col bg-charcoal text-ivory">
      <div className="px-5 pb-4 pt-6">
        <p className="font-serif text-2xl leading-tight">Vesper Fern</p>
        <p className="text-[11px] uppercase tracking-[0.2em] text-gold">Studio OS</p>
      </div>
      <nav className="flex-1 space-y-0.5 px-2" aria-label="Ana menü">
        {NAV.map((item) => {
          const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center justify-between rounded-md px-3 py-2 text-sm transition",
                active ? "bg-charcoal-2 text-ivory" : "text-[#cfc8ba] hover:bg-charcoal-2 hover:text-ivory",
              )}
              aria-current={active ? "page" : undefined}
            >
              <span className={cn(active && "border-l-2 border-gold pl-2")}>{item.label}</span>
              {item.phase > 1 && <span className="text-[10px] text-[#8d867a]">Faz {item.phase}</span>}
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
