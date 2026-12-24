import Link from "next/link";
import { cn } from "@/lib/cn";
import { getActiveShop } from "@/lib/data/shops";

const ITEMS = [
  ["/settings", "Marka"],
  ["/settings/shops", "Mağazalar"],
  ["/settings/production", "Üretim & ücretler"],
  ["/settings/figures", "Figür atölyesi"],
  ["/settings/scoring", "Skor ağırlıkları"],
  ["/settings/integrations", "Entegrasyonlar"],
] as const;

/** Figür atölyesi sekmesi yalnızca 3D figür mağazasında görünür. */
export async function SettingsNav({ active }: { active: string }) {
  const figures = (await getActiveShop()).businessType === "FIGURE_3D";
  return (
    <nav className="mb-6 flex flex-wrap gap-1 border-b border-line">
      {ITEMS.filter(([href]) => figures || href !== "/settings/figures").map(([href, label]) => (
        <Link key={href} href={href} className={cn("-mb-px border-b-2 px-3 py-2 text-sm", active === href ? "border-charcoal font-medium" : "border-transparent text-muted")}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
