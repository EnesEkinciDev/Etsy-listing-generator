import Link from "next/link";
import { cn } from "@/lib/cn";

const ITEMS = [
  ["/settings", "Marka"],
  ["/settings/production", "Üretim & ücretler"],
  ["/settings/scoring", "Skor ağırlıkları"],
  ["/settings/integrations", "Entegrasyonlar"],
] as const;

export function SettingsNav({ active }: { active: string }) {
  return (
    <nav className="mb-6 flex gap-1 border-b border-line">
      {ITEMS.map(([href, label]) => (
        <Link key={href} href={href} className={cn("-mb-px border-b-2 px-3 py-2 text-sm", active === href ? "border-gold font-medium" : "border-transparent text-muted")}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
