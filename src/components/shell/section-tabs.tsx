"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { agencyHref, locateSection, type BusinessType } from "./nav";

/**
 * Bölüm sekmeleri: sol menüdeki bölümün alt sayfaları ve "bu sayfada ne yapılır" satırı.
 * Tek sayfalı bölümlerde (ör. Genel Bakış) gösterilmez.
 */
export function SectionTabs({ businessType, hidden, badges = {}, agency = false }: { businessType: BusinessType; hidden: string[]; badges?: Record<string, number>; agency?: boolean }) {
  const pathname = usePathname();
  if (agency && agencyHref(pathname)) return null;
  const loc = locateSection(businessType, pathname, hidden);
  if (!loc || loc.items.length < 2) return null;
  return (
    <div data-testid="section-tabs" className="mb-6">
      <div className="flex flex-wrap gap-1 border-b border-line" role="tablist" aria-label={loc.section.label}>
        {loc.items.map((item) => {
          const current = item.href === loc.item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              role="tab"
              aria-selected={current}
              className={cn(
                "-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm transition",
                current ? "border-charcoal font-medium text-charcoal" : "border-transparent text-muted hover:text-charcoal",
              )}
            >
              {item.tab ?? item.label}
              {!!badges[item.href] && <span className="rounded-full bg-gold px-1.5 text-[10px] font-semibold text-charcoal">{badges[item.href]}</span>}
            </Link>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-muted">{loc.item.hint}</p>
    </div>
  );
}
