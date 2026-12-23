import Link from "next/link";
import { BRAND } from "@/lib/config/brand";

const SECTIONS = [
  ["#nasil-calisir", "Nasıl çalışır"],
  ["#urunler", "Ürünler"],
  ["#satis-kanallari", "Satış kanalları"],
  ["#sorular", "Sorular"],
] as const;

/** Herkese açık sayfalardaki düğme ölçüsü; renk çağıran yerde verilir. */
export const publicButton = "inline-flex items-center justify-center whitespace-nowrap px-6 py-3.5 text-[15px] font-medium transition-colors";

export function Wordmark({ className = "text-xl" }: { className?: string }) {
  return (
    <span lang="en" className={`font-serif uppercase leading-none tracking-[0.2em] ${className}`}>
      {BRAND.name}
    </span>
  );
}

/** Herkese açık sayfaların ortak üst menüsü. "/" oturumsuz ziyaretçide tanıtım sayfasıdır. */
export function PublicHeader({ sections = false, overlay = false }: { sections?: boolean; overlay?: boolean }) {
  return (
    <header className={overlay ? "absolute inset-x-0 top-0 z-10 text-ivory" : "bg-charcoal text-ivory"}>
      <div className="mx-auto flex max-w-[84rem] items-center justify-between gap-4 px-5 py-5 sm:px-10">
        <Link href="/" prefetch={false} aria-label={`${BRAND.name} ana sayfa`}>
          <Wordmark className="text-base sm:text-xl" />
        </Link>
        {sections && (
          <nav aria-label="Sayfa bölümleri" className="hidden gap-9 text-[15px] text-ivory/75 lg:flex">
            {SECTIONS.map(([href, label]) => (
              <a key={href} className="transition-colors hover:text-ivory" href={href}>
                {label}
              </a>
            ))}
          </nav>
        )}
        <div className="flex items-center gap-1 text-[15px] sm:gap-3">
          <Link href="/basvuru" className="px-2 py-2 text-ivory/75 transition-colors hover:text-ivory sm:px-3">
            Başvur
          </Link>
          <Link href="/login" className="whitespace-nowrap border border-ivory/40 px-4 py-2 transition-colors hover:border-ivory hover:bg-ivory hover:text-charcoal">
            Giriş yap
          </Link>
        </div>
      </div>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="border-t border-ivory/20 bg-charcoal text-mist">
      <div className="mx-auto flex max-w-[84rem] flex-col gap-8 px-5 py-12 text-sm sm:px-10 md:flex-row md:items-end md:justify-between">
        <div>
          <Wordmark className="text-lg text-ivory" />
          <p className="mt-4 max-w-md text-[13px] leading-relaxed">
            Etsy, Etsy, Inc.&apos;in; Shopify, Shopify Inc.&apos;in ticari markasıdır. {BRAND.name} bağımsız bir hizmettir; bu şirketler tarafından
            onaylanmamış veya desteklenmemiştir.
          </p>
        </div>
        <div className="flex gap-7">
          <Link className="hover:text-ivory" href="/basvuru">Başvuru</Link>
          <Link className="hover:text-ivory" href="/login">Giriş</Link>
        </div>
      </div>
    </footer>
  );
}
