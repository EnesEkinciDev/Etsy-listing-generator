import Image from "next/image";
import Link from "next/link";
import { PublicFooter, PublicHeader, publicButton } from "@/components/public/public-shell";
import { BRAND } from "@/lib/config/brand";
import { AuthHashForwarder } from "./auth-hash-forwarder";

export const metadata = { title: { absolute: `${BRAND.name} · 3D figür satıcıları için üretim ve mağaza yönetimi` } };

const STEPS = [
  ["Siparişi gönderin", "Etsy sipariş dosyanızı yükleyin ya da siparişi tek tek girin. Tutarı fiyat listenize göre baştan görürsünüz."],
  ["Basalım ve boyayalım", "Figürü seçtiğiniz boyda reçine veya PLA olarak basarız. İsterseniz boyalı teslim ederiz."],
  ["Kargoya kadar izleyin", "Her siparişin alındı mı, üretimde mi, kargoda mı olduğunu panelinizde görürsünüz."],
] as const;

const PRODUCTS = [
  ["Reçine figür", "İnce detay isteyen heykel ve karakterler"],
  ["PLA figür", "Büyük boylar ve sade yüzeyler"],
  ["Boyalı figür", "Baskıdan sonra boyanıp teslim edilen parçalar"],
] as const;

/** Yalnızca bugün çalışan kanal "Kullanımda" yazar; hazırlananlar açıkça ayrılır. */
const CHANNELS = [
  { name: "Etsy", live: true, text: "Sipariş dosyası yükleme, görselden ilan metni, 13 etiket ve Etsy ücretleriyle kâr hesabı." },
  { name: "Shopify", live: false, text: "Shopify mağazanızdaki siparişleri aynı panelden yönetmek için hazırlanıyor." },
] as const;

const TOOLS = [
  ["Görselden ilan", "Figürün görselini yükleyin; başlık, etiketler ve açıklama Etsy kurallarına göre hazırlanır."],
  ["Boya göre maliyet", "Reçine, filament, boya ve sarf fiyatlarından her boyun maliyetini çıkarın."],
  ["Net kâr", "Satış ücretleri, üretim ve kargo düşülünce elinizde ne kaldığını fiyat vermeden önce görün."],
  ["Yayın öncesi kontrol", "Tasarımın kaynağı ve ürün fotoğrafları sorgulanır, eksikler listelenir."],
] as const;

const FAQ = [
  ["Kendi hesabım ve panelim mi olacak?", "Evet. Her satıcının paneli ayrıdır. Siparişlerinizi, fiyatlarınızı ve ilanlarınızı diğer satıcılar görmez."],
  ["Etsy hesabımı bağlamam gerekiyor mu?", "Hayır. Sipariş dosyanızı yükleyerek ya da siparişi elle girerek başlayabilirsiniz."],
  ["İlanlarım benden habersiz yayınlanır mı?", "Hayır. Hazırlanan ilanı siz inceler, siz onaylarsınız."],
  ["Shopify mağazam var, katılabilir miyim?", "Shopify bağlantısı henüz açık değil. Şu an Etsy mağazaları için başvuru alıyoruz."],
  ["Başvurudan sonra ne olur?", "Başvurunuzu inceleriz. Onaylanınca e-postanıza davet gelir, şifrenizi belirleyip panelinize girersiniz."],
] as const;

const wrap = "mx-auto max-w-[84rem] px-5 sm:px-10";
const h2 = "text-balance text-[2.25rem] leading-[1.1] sm:text-5xl";

/** Herkese açık tanıtım sayfası. proxy.ts oturumsuz ziyaretçiye "/" adresinde bunu gösterir. */
export default function LandingPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <AuthHashForwarder />
      <main className="flex-1">
        <section className="relative overflow-hidden bg-charcoal text-ivory">
          <PublicHeader sections overlay />
          <div className="relative mx-auto flex max-w-[96rem] flex-col lg:min-h-[min(56rem,100svh)] lg:justify-end">
            <Image
              src="/brand/statue.webp"
              alt=""
              width={1800}
              height={1620}
              priority
              sizes="(min-width: 1024px) 62rem, 120vw"
              className="pointer-events-none ml-[-22%] mt-20 w-[128%] max-w-none lg:absolute lg:bottom-0 lg:right-0 lg:m-0 lg:h-[92%] lg:w-auto"
            />
            <div className={`${wrap} relative w-full pb-16 pt-10 lg:pt-0 lg:pb-24`}>
              <h1 className="text-[2.75rem] leading-[1.05] sm:text-7xl xl:text-[5.25rem]">
                Satış sizden,
                <br />
                üretim bizden.
              </h1>
              <p className="mt-7 max-w-md text-lg leading-relaxed text-ivory/75">
                3D figür satıcıları için üretim ve mağaza yönetimi. Siparişinizi gönderin, kargoya kadar her adımı kendi panelinizden izleyin.
              </p>
              <div className="mt-9 flex flex-wrap gap-3">
                <Link href="/basvuru" className={`${publicButton} bg-ivory text-charcoal hover:bg-white`}>
                  Mağazanız için başvurun
                </Link>
                <a href="#nasil-calisir" className={`${publicButton} border border-ivory/40 hover:border-ivory`}>
                  Nasıl çalışır
                </a>
              </div>
            </div>
          </div>
        </section>

        <section id="nasil-calisir" className={`${wrap} scroll-mt-6 py-20 lg:py-32`}>
          <h2 className={`${h2} max-w-2xl`}>Sipariş gelir, figür yola çıkar</h2>
          <ol className="mt-14 grid gap-10 md:grid-cols-3 md:gap-12">
            {STEPS.map(([t, d], i) => (
              <li key={t} className="border-t border-charcoal pt-6">
                <span className="font-serif text-5xl leading-none" aria-hidden="true">
                  {i + 1}
                </span>
                <h3 className="mt-8 text-xl font-medium">{t}</h3>
                <p className="mt-2 max-w-sm leading-relaxed text-muted">{d}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="urunler" className="scroll-mt-6 bg-white">
          <div className="mx-auto grid max-w-[96rem] lg:grid-cols-2">
            <div className="relative min-h-[26rem] overflow-hidden bg-charcoal lg:min-h-[44rem]">
              <Image src="/brand/statue-detail.webp" alt="" fill sizes="(min-width: 1024px) 50vw, 100vw" className="object-cover" />
            </div>
            <div className="flex flex-col justify-center px-5 py-16 sm:px-10 lg:px-20">
              <h2 className={h2}>Önce figür</h2>
              <p className="mt-5 max-w-md text-lg leading-relaxed text-muted">Üretimin merkezinde 3D baskı figür var. Boyu, malzemeyi ve bitişi siz seçersiniz.</p>
              <ul className="mt-10">
                {PRODUCTS.map(([t, d]) => (
                  <li key={t} className="border-t border-line py-5">
                    <h3 className="text-xl font-medium">{t}</h3>
                    <p className="mt-1 text-muted">{d}</p>
                  </li>
                ))}
                <li className="flex items-baseline justify-between gap-6 border-y border-line py-5 text-muted">
                  <span className="text-xl">Yeni ürün türleri</span>
                  <span className="text-sm">Hazırlanıyor</span>
                </li>
              </ul>
            </div>
          </div>
        </section>

        <section id="satis-kanallari" className={`${wrap} scroll-mt-6 py-20 lg:py-32`}>
          <div className="grid gap-10 lg:grid-cols-[1fr_1.4fr] lg:gap-20">
            <h2 className={h2}>Satış kanalları tek panelde toplanıyor</h2>
            <dl>
              {CHANNELS.map((c) => (
                <div key={c.name} className="grid gap-x-8 gap-y-3 border-t border-line py-8 last:border-b sm:grid-cols-[11rem_1fr]" data-channel={c.name}>
                  <dt>
                    <span className={`font-serif text-4xl leading-none ${c.live ? "" : "text-muted"}`}>{c.name}</span>
                    <span className="mt-3 flex items-center gap-2 text-sm">
                      <span className={`size-2 rounded-full ${c.live ? "bg-ok" : "border border-muted"}`} aria-hidden="true" />
                      {c.live ? "Kullanımda" : "Hazırlanıyor"}
                    </span>
                  </dt>
                  <dd className="max-w-lg text-lg leading-relaxed text-muted">{c.text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="bg-charcoal text-ivory">
          <div className={`${wrap} py-20 lg:py-32`}>
            <h2 className={`${h2} max-w-2xl`}>İki şekilde çalışabilirsiniz</h2>
            <div className="mt-14 grid md:grid-cols-2">
              <div className="flex flex-col border-t border-ivory/25 py-10 md:pr-14">
                <h3 className="font-serif text-3xl">Üretimi bize bırakın</h3>
                <p className="mt-4 max-w-md grow leading-relaxed text-ivory/75">
                  Mağazanızı siz yönetirsiniz, figürleri biz üretiriz. Sipariş, fiyat listesi ve kazanç takibi müşteri portalınızda durur.
                </p>
                <Link href="/basvuru?tur=uretim" className={`${publicButton} mt-9 self-start bg-ivory text-charcoal hover:bg-white`}>
                  Üretim için başvurun
                </Link>
              </div>
              <div className="flex flex-col border-t border-ivory/25 py-10 md:border-l md:pl-14">
                <h3 className="font-serif text-3xl">Mağazanızı buradan yönetin</h3>
                <p className="mt-4 max-w-md grow leading-relaxed text-ivory/75">
                  Kendi mağazanız için ayrı bir çalışma alanı açılır. Ürün, ilan, fiyat ve satış takibi sizde; takıldığınızda ekibimiz yardımcı olur.
                </p>
                <Link href="/basvuru?tur=magaza" className={`${publicButton} mt-9 self-start border border-ivory/40 hover:border-ivory`}>
                  Mağaza paneli için başvurun
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section className={`${wrap} py-20 lg:py-32`}>
          <h2 className={`${h2} max-w-2xl`}>Mağaza panelinde sizi bekleyenler</h2>
          <dl className="mt-14 grid gap-x-16 gap-y-10 sm:grid-cols-2">
            {TOOLS.map(([t, d]) => (
              <div key={t}>
                <dt className="text-xl font-medium">{t}</dt>
                <dd className="mt-2 max-w-md leading-relaxed text-muted">{d}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="sorular" className="scroll-mt-6 bg-white">
          <div className={`${wrap} grid gap-10 py-20 lg:grid-cols-[1fr_1.4fr] lg:gap-20 lg:py-32`}>
            <h2 className={h2}>Sık sorulanlar</h2>
            <div className="border-b border-line">
              {FAQ.map(([q, a]) => (
                <details key={q} className="group border-t border-line">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-6 text-lg font-medium [&::-webkit-details-marker]:hidden">
                    {q}
                    <span aria-hidden="true" className="text-2xl font-light leading-none transition-transform group-open:rotate-45">
                      +
                    </span>
                  </summary>
                  <p className="max-w-xl pb-7 leading-relaxed text-muted">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="relative overflow-hidden bg-charcoal text-ivory">
          <Image src="/brand/statue-wing.webp" alt="" fill sizes="100vw" className="object-cover object-right opacity-25 md:opacity-100" />
          <div className={`${wrap} relative py-24 lg:py-40`}>
            <h2 className={`${h2} max-w-xl`}>İlk siparişinizi birlikte çıkaralım</h2>
            <div className="mt-10 flex flex-wrap gap-3">
              <Link href="/basvuru" className={`${publicButton} bg-ivory text-charcoal hover:bg-white`}>
                Başvuru formunu açın
              </Link>
              <Link href="/login" className={`${publicButton} border border-ivory/40 hover:border-ivory`}>
                Hesabım var, giriş yap
              </Link>
            </div>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
