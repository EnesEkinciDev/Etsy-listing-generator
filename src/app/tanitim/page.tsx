import Link from "next/link";
import { FigurePanel } from "@/components/public/figure-panel";
import { PublicFooter, PublicHeader } from "@/components/public/public-shell";
import { BRAND } from "@/lib/config/brand";
import { AuthHashForwarder } from "./auth-hash-forwarder";

export const metadata = { title: { absolute: `${BRAND.name} · Etsy figür mağazaları için 3D üretim ve ilan` } };

const SERVICES = [
  ["Figür üretimi", "Etsy siparişlerinizi gönderin; reçine veya PLA figürlerinizi biz basalım, isterseniz boyalı teslim edelim."],
  ["Sipariş takibi", "Her sipariş alındı, üretimde veya kargolandı olarak görünür. Durumu sormanız gerekmez."],
  ["Görselden Etsy ilanı", "Figürün görselini yükleyin; başlık, 13 etiket ve açıklama Etsy kurallarına göre hazırlanır."],
  ["Boy ve maliyet", "Reçine, filament, boya ve sarf fiyatlarından her boyun gerçek maliyetini çıkarın."],
  ["Fiyat ve kâr", "Etsy ücretleri, üretim ve kargo düşülünce elinizde ne kaldığını satış fiyatını belirlemeden görün."],
  ["Telif ve fotoğraf kontrolü", "Tasarımın kaynağı ve ürün fotoğrafı ilan yayına çıkmadan önce sorgulanır; eksikler listelenir."],
] as const;

const STEPS = [
  ["Başvurun", "Kısa formda mağazanızı ve ne sattığınızı anlatın."],
  ["Davetinizi alın", "Başvurunuzu inceliyoruz. Onaylanınca size davet gelir, şifrenizi siz belirlersiniz."],
  ["Panelinize girin", "Giriş yaptığınızda size tanımlı panel açılır ve sıradaki adımı gösterir."],
] as const;

const cta = "inline-flex items-center justify-center rounded-md px-5 py-3 text-sm font-medium transition";

/** Herkese açık ajans sayfası. proxy.ts oturumsuz ziyaretçiye "/" adresinde bunu gösterir. */
export default function LandingPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <AuthHashForwarder />
      <PublicHeader sections />
      <main className="flex-1">
        <section className="bg-charcoal text-ivory">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 pb-16 pt-10 sm:px-8 lg:grid-cols-[1fr_1.05fr] lg:items-center lg:gap-14 lg:pb-24 lg:pt-14">
            <div>
              <h1 className="text-balance text-[2.75rem] font-medium leading-[1.02] sm:text-6xl">Etsy figür mağazanızın üretim ve ilan ekibi</h1>
              <p className="mt-6 max-w-lg text-base leading-relaxed text-[#d9d2c4]">
                Siz satışa odaklanın. Figürlerinizi basar, ilanlarınızı hazırlar, her siparişin kargoya kadar nerede olduğunu tek panelde gösteririz.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/basvuru" className={`${cta} bg-ivory text-charcoal hover:bg-white`}>
                  Mağazanız için başvurun
                </Link>
                <Link href="/login" className={`${cta} border border-[#6b665e] hover:border-ivory`}>
                  Panelinize girin
                </Link>
              </div>
            </div>
            <figure className="relative pb-14 sm:pb-10">
              <div className="rounded-sm bg-[#24494d] px-4 pb-24 pt-6 sm:px-10">
                <FigurePanel ruler className="mx-auto block max-h-[36rem] w-full" />
              </div>
              <figcaption className="absolute bottom-0 left-4 right-4 rounded-md bg-ivory p-4 text-charcoal shadow-2xl sm:left-auto sm:right-6 sm:w-80">
                <div className="flex items-baseline justify-between gap-3 text-xs text-muted">
                  <span>Örnek ilan</span>
                  <span className="tabular-nums">13 etiket</span>
                </div>
                <p lang="en" className="mt-1 font-serif text-xl font-semibold leading-tight">
                  Athena Statue, Painted 3D Printed Figure
                </p>
                <p className="mt-2 text-xs text-muted">Aynı model, dört boy: 4, 6, 8 ve 10 inç. Her boyun maliyeti ayrı hesaplanır.</p>
              </figcaption>
            </figure>
          </div>
        </section>

        <section id="hizmetler" className="mx-auto max-w-6xl scroll-mt-6 px-5 py-16 sm:px-8 lg:py-24">
          <h2 className="max-w-xl text-balance text-4xl font-medium leading-tight">Bir figürün satılıp kapıya ulaşması için gereken her iş</h2>
          <dl className="mt-10 grid gap-x-14 md:grid-cols-2">
            {SERVICES.map(([t, d]) => (
              <div key={t} className="border-t border-[#cfc4ad] py-6">
                <dt className="font-serif text-2xl font-semibold">{t}</dt>
                <dd className="mt-2 max-w-md text-sm leading-relaxed text-[#57534b]">{d}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="calisma-bicimi" className="scroll-mt-6 bg-ivory-2">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 lg:py-24">
            <h2 className="text-balance text-4xl font-medium leading-tight">Bizimle iki şekilde çalışabilirsiniz</h2>
            <div className="mt-10 grid gap-5 md:grid-cols-2">
              <div className="flex flex-col rounded-md bg-burgundy p-7 text-ivory sm:p-9">
                <h3 className="text-3xl font-medium">Üretimi bize bırakın</h3>
                <p className="mt-3 text-sm leading-relaxed text-[#f0e0e2]">
                  Etsy sipariş dosyanızı yükleyin ya da siparişi tek tek girin. Fiyatı baştan görür, siparişinizin üretimde mi kargoda mı olduğunu portaldan izlersiniz.
                </p>
                <Link href="/basvuru?tur=uretim" className={`${cta} mt-8 self-start bg-ivory text-charcoal hover:bg-white`}>
                  Üretim müşterisi olarak başvurun
                </Link>
              </div>
              <div className="flex flex-col rounded-md bg-teal p-7 text-ivory sm:p-9">
                <h3 className="text-3xl font-medium">Mağazanızı siz yönetin</h3>
                <p className="mt-3 text-sm leading-relaxed text-[#dfe8e6]">
                  Kendi Etsy mağazanız için ayrı bir panel açılır. Ürün, ilan, fiyat ve satış takibi sizde; takıldığınızda ajans ekibi panelinize girip yardımcı
                  olur.
                </p>
                <Link href="/basvuru?tur=magaza" className={`${cta} mt-8 self-start bg-ivory text-charcoal hover:bg-white`}>
                  Mağaza sahibi olarak başvurun
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section id="nasil-baslar" className="mx-auto max-w-6xl scroll-mt-6 px-5 py-16 sm:px-8 lg:py-24">
          <h2 className="text-4xl font-medium leading-tight">Nasıl başlar</h2>
          <ol className="mt-10 grid gap-8 md:grid-cols-3">
            {STEPS.map(([t, d], i) => (
              <li key={t}>
                <p className="flex items-baseline gap-3 font-serif text-2xl font-semibold">
                  <span className="text-[#8a6a38]">{i + 1}</span>
                  {t}
                </p>
                <p className="mt-2 max-w-xs text-sm leading-relaxed text-[#57534b]">{d}</p>
              </li>
            ))}
          </ol>
          <div className="mt-14 flex flex-wrap items-center justify-between gap-4 border-t border-[#cfc4ad] pt-8">
            <p className="max-w-lg text-sm leading-relaxed text-[#57534b]">
              Hesabınız varsa ayrı bir adres aramayın: ekip, mağaza sahibi ve müşteri aynı yerden girer; hesabınıza tanımlı panel açılır.
            </p>
            <Link href="/login" className={`${cta} bg-charcoal text-ivory hover:bg-charcoal-2`}>
              Giriş yap
            </Link>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
