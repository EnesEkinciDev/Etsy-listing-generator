import Link from "next/link";
import { cn } from "@/lib/cn";

const ITEMS = [
  ["/intelligence", "Genel bakış & kaynaklar"],
  ["/intelligence/evidence", "Pazar kanıtları"],
  ["/intelligence/keywords", "Anahtar kelimeler"],
  ["/intelligence/competitors", "Rakipler & bestseller"],
  ["/intelligence/pinterest", "Pinterest trendleri"],
] as const;

export function IntelligenceNav({ active }: { active: string }) {
  return (
    <nav className="mb-6 flex flex-wrap gap-1 border-b border-line" aria-label="Pazar araştırması sekmeleri">
      {ITEMS.map(([href, label]) => (
        <Link
          key={href}
          href={href}
          aria-current={active === href ? "page" : undefined}
          className={cn("-mb-px border-b-2 px-3 py-2 text-sm", active === href ? "border-charcoal font-medium" : "border-transparent text-muted hover:text-charcoal")}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
