import Link from "next/link";
import { BRAND } from "@/lib/config/brand";

/** Herkese açık sayfaların ortak üst menüsü. "/" oturumsuz ziyaretçide tanıtım sayfasıdır. */
export function PublicHeader({ sections = false }: { sections?: boolean }) {
  return (
    <header className="bg-charcoal text-ivory">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <Link href="/" prefetch={false} className="font-serif text-2xl leading-none">
          {BRAND.name}
        </Link>
        {sections && (
          <nav aria-label="Sayfa bölümleri" className="hidden gap-7 text-sm text-[#d9d2c4] md:flex">
            <a className="hover:text-ivory" href="#hizmetler">Hizmetler</a>
            <a className="hover:text-ivory" href="#calisma-bicimi">Çalışma biçimi</a>
            <a className="hover:text-ivory" href="#nasil-baslar">Nasıl başlar</a>
          </nav>
        )}
        <div className="flex items-center gap-1 text-sm sm:gap-2">
          <Link href="/basvuru" className="rounded-md px-3 py-2 text-[#d9d2c4] hover:text-ivory">
            Başvur
          </Link>
          <Link href="/login" className="whitespace-nowrap rounded-md border border-[#6b665e] px-3.5 py-2 font-medium hover:border-ivory">
            Giriş yap
          </Link>
        </div>
      </div>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="bg-charcoal text-[#cfc8ba]">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 text-sm sm:px-8 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="font-serif text-2xl text-ivory">{BRAND.name}</p>
          <p className="mt-2 max-w-md text-xs leading-relaxed">
            Etsy, Etsy, Inc.&apos;in ticari markasıdır. {BRAND.name} bağımsız bir hizmettir; Etsy tarafından onaylanmamış veya desteklenmemiştir.
          </p>
        </div>
        <div className="flex gap-6">
          <Link className="hover:text-ivory" href="/basvuru">Başvuru</Link>
          <Link className="hover:text-ivory" href="/login">Giriş</Link>
        </div>
      </div>
    </footer>
  );
}
