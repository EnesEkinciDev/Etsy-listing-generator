"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

const ITEMS = [
  ["/portal", "Özet"],
  ["/portal/orders", "Siparişler"],
  ["/portal/prices", "Fiyat listesi"],
  ["/portal/earnings", "Kazançlar"],
  ["/portal/magaza", "Mağaza bilgilerim"],
  ["/portal/guide", "Dosyayı nereden alırım?"],
] as const;

export function PortalNav() {
  const pathname = usePathname();
  return (
    <nav className="flex flex-wrap gap-1" aria-label="Portal menüsü">
      {ITEMS.map(([href, label]) => {
        const active = href === "/portal" ? pathname === "/portal" : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn("rounded-md px-3 py-1.5 text-sm", active ? "bg-charcoal-2 text-ivory" : "text-[#cfc8ba] hover:bg-charcoal-2 hover:text-ivory")}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
