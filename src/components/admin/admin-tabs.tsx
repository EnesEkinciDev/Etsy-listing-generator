import Link from "next/link";
import { cn } from "@/lib/cn";

const TABS = [
  { key: "team", label: "Ekip ve yetkiler", href: "/admin" },
  { key: "prompts", label: "AI promptları", href: "/admin/prompts" },
] as const;

/** Yönetim alanı sekmeleri (yalnızca mağaza sahibi görür). */
export function AdminTabs({ active }: { active: (typeof TABS)[number]["key"] }) {
  return (
    <nav className="flex gap-1 border-b border-line text-sm" aria-label="Yönetim bölümleri">
      {TABS.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          className={cn("-mb-px border-b-2 px-3 py-2", t.key === active ? "border-teal font-medium text-charcoal" : "border-transparent text-muted hover:text-charcoal")}
          aria-current={t.key === active ? "page" : undefined}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
