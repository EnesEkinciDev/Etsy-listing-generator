"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { agencyHref } from "./nav";

/** Müşteri mağazası açıkken uyarı. Ana panel sayfaları mağazaya bağlı olmadığı için orada gösterilmez. */
export function SupportBanner({ shopName }: { shopName: string }) {
  if (agencyHref(usePathname())) return null;
  return (
    <div data-testid="support-banner" className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#efd9a7] bg-[#fbf0d9] px-4 py-2 text-sm text-[#7a5300]">
      <span>
        <b>Müşteri mağazası: {shopName}</b> · Ana panel yetkisiyle, mağaza sahibi gibi çalışıyorsunuz. Yaptığınız her işlem kayda geçer.
      </span>
      <Link href="/ana-panel/magazalar" className="font-medium text-teal hover:underline">
        Tüm mağazalar →
      </Link>
    </div>
  );
}
