"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { locateNav, type BusinessType } from "./nav";

/**
 * Her sayfanın üstündeki ince rehber şeridi: hangi adımdasınız, bu sayfada ne yapılır,
 * iş akışında sırada ne var. Genel Bakış'ta gösterilmez (orada başlangıç rehberi var).
 */
export function PageGuide({ businessType, hidden }: { businessType: BusinessType; hidden: string[] }) {
  const pathname = usePathname();
  const loc = locateNav(businessType, pathname, hidden);
  if (!loc || loc.item.href === "/") return null;
  const isDetail = pathname !== loc.item.href;
  return (
    <div data-testid="page-guide" className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 rounded-md border border-line bg-white/60 px-4 py-2 text-xs">
      <p className="text-muted">
        <span className="font-medium text-charcoal">
          {loc.group.step !== undefined ? `Adım ${loc.group.step} · ` : ""}
          {loc.group.title}
        </span>
        <span className="mx-1.5">›</span>
        {isDetail ? (
          <Link href={loc.item.href} className="text-teal hover:underline">
            {loc.item.label}
          </Link>
        ) : (
          <span className="text-charcoal">{loc.item.label}</span>
        )}
        <span className="mx-1.5">—</span>
        {loc.item.hint}
      </p>
      {loc.next && (
        <Link href={loc.next.item.href} className="shrink-0 font-medium text-teal hover:underline">
          Sonraki adım: {loc.next.item.label} →
        </Link>
      )}
    </div>
  );
}
