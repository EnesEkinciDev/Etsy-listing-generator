import Image from "next/image";
import Link from "next/link";
import { PublicFooter, PublicHeader, publicButton } from "@/components/public/public-shell";
import { BRAND } from "@/lib/config/brand";
import { AuthHashForwarder } from "./auth-hash-forwarder";

export const metadata = { title: { absolute: `${BRAND.name} · 3D figür satıcıları için üretim ve mağaza yönetimi` } };

const STEPS = [
  ["Dosyayı bırakın", "Etsy'den indirdiğiniz sipariş dosyasını yükleyin. Her figürün tutarı fiyat listenizden çıkar, siparişi verirken önünüzde durur."],
  ["Reçine kürlensin, boya kurusun", "Figür istediğiniz boyda basılır. Boyalı seçtiyseniz fırçadan geçmeden kutuya girmez."],
  ["“Kargom nerede?” derdi bitsin", "Üretimde, boyanıyor, paketlendi, kargolandı. Alıcınız sorduğunda cevabı panelinizden okursunuz."],
] as const;

/** Görseller scripts/figures/render.cpp çizimidir; sayfada ürün fotoğrafı olmadığı yazılır. */
const FINISHES = [
  { name: "Reçine", image: "/brand/figure-warrior.webp", alt: "Miğferli savaşçı büstü, beyaz", text: "Miğferin kıvrımı, tüyün ucu, kumaşın katı. Yakından bakılacak figürler için." },
  { name: "PLA", image: "/brand/figure-owl.webp", alt: "Katman çizgileri görünen gri baykuş", text: "Katman çizgisi bellidir, saklamayız. Büyük boyda hafif, sade formda güçlüdür." },
  { name: "Boyalı", image: "/brand/figure-anubis.webp", alt: "Siyah ve altın boyalı, çakal başlı büst", text: "Baskıdan çıkar, boya masasına oturur. Alıcınız kutuyu açınca rafa koyar." },
] as const;

/** Yalnızca bugün çalışan kanal "Kullanımda" yazar; hazırlananlar açıkça ayrılır. */
const CHANNELS = [
  { name: "Etsy", live: true, text: "Sipariş dosyanızı okur, figür görselinden başlık, 13 etiket ve açıklama çıkarır, Etsy kesintilerini kârdan düşer." },
  { name: "Shopify", live: false, text: "Shopify siparişleri de aynı atölye sırasına girecek. Açılınca burada “Kullanımda” yazacak." },
] as const;

const TOOLS = [
  ["Reçinenin gramına kadar", "Reçine, filament, boya ve sarf fiyatını bir kez girin; 4 inç ile 10 inç arasındaki farkı rakamla görün."],
  ["Etsy payını aldıktan sonra", "Ücretler, üretim ve kargo düşer, elinizde kalan yazar. Zarar eden boyu ilana koymadan yakalarsınız."],
  ["Görselden ilana", "Figürün görselini yükleyin; İngilizce başlık, etiketler ve açıklama taslağı hazır olsun. Son söz sizin."],
  ["“Bu tasarım kimin?”", "Kaynağı belirsiz model ve eksik fotoğraf, ilan yayına çıkmadan önünüze gelir."],
] as const;

const FAQ = [
  ["Başka satıcılar siparişlerimi görür mü?", "Hayır. Her satıcının paneli ayrıdır; siparişleriniz, fiyatlarınız ve ilanlarınız diğer satıcılara kapalıdır."],
  ["Etsy şifremi verecek miyim?", "Hayır. Sipariş dosyasını siz indirip yüklersiniz ya da siparişi elle girersiniz."],
  ["İlanım ben görmeden yayına çıkar mı?", "Çıkmaz. Taslağı siz okur, siz onaylarsınız."],
  ["Shopify'da satıyorum, beklemeli miyim?", "Şimdilik evet. Shopify bağlantısı henüz açık değil; şu an Etsy mağazalarının başvurusunu alıyoruz."],
  ["Formu gönderdim, sıra kimde?", "Bizde. Başvurunuzu okuruz; onaylarsak e-postanıza davet gelir, şifrenizi belirleyip panelinize girersiniz."],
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
          <div className="relative mx-auto max-w-[110rem] lg:min-h-[max(52rem,min(62rem,100svh))]">
            <div className={`${wrap} relative z-[1] pt-28 lg:pt-36`}>
              <h1 className="max-w-[12ch] text-[3.25rem] leading-[1.02] sm:text-7xl xl:text-[5.5rem]">Mermer sandığınız reçine.</h1>
              <p className="mt-6 max-w-sm text-lg leading-relaxed text-ivory/75">
                Baykuş da basarız, savaşçı da, kendi karakterinizi de. Etsy&apos;de siz satarsınız; reçine, boya ve kargo sırası bizim masamızda.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/basvuru" className={`${publicButton} bg-ivory text-charcoal hover:bg-white`}>
                  Figürünüzü anlatın
                </Link>
                <a href="#nasil-calisir" className={`${publicButton} border border-ivory/40 hover:border-ivory`}>
                  Atölyeye bakın
                </a>
              </div>
            </div>
            <picture>
              <source media="(min-width: 1024px)" srcSet="/brand/pantheon.webp" width={2400} height={1067} />
              {/* Telefon ve bilgisayar için iki ayrı kadraj: next/image tek kaynak verir. */}
              <img
                src="/brand/pantheon-tall.webp"
                alt="Kaideler üzerinde beş figür: baykuş, Mısır kedisi, miğferli savaşçı, çakal başlı büst ve kanatlı heykel"
                width={1100}
                height={1360}
                fetchPriority="high"
                className="pointer-events-none mx-auto mt-4 w-full max-w-xl lg:absolute lg:inset-x-0 lg:bottom-0 lg:mt-0 lg:h-auto lg:max-w-none"
              />
            </picture>
          </div>
        </section>

        <section id="nasil-calisir" className={`${wrap} scroll-mt-6 py-20 lg:py-32`}>
          <h2 className={`${h2} max-w-2xl`}>Siparişten kutuya üç durak</h2>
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

        <section id="urunler" className="scroll-mt-6 bg-charcoal text-ivory">
          <div className={`${wrap} py-20 lg:py-32`}>
            <h2 className={`${h2} max-w-2xl`}>Beyaz mı kalsın, boyansın mı?</h2>
            <ul className="mt-14 grid gap-12 md:grid-cols-3 md:gap-8">
              {FINISHES.map((f) => (
                <li key={f.name}>
                  <Image src={f.image} alt={f.alt} width={720} height={880} sizes="(min-width: 768px) 30vw, 100vw" className="w-full" />
                  <h3 className="mt-6 border-t border-ivory/25 pt-6 font-serif text-3xl">{f.name}</h3>
                  <p className="mt-3 max-w-sm leading-relaxed text-ivory/75">{f.text}</p>
                </li>
              ))}
            </ul>
            <p className="mt-12 text-sm text-mist">Bu sayfadaki figürler bilgisayar çizimidir, üretim fotoğrafı değildir.</p>
          </div>
        </section>

        <section id="satis-kanallari" className={`${wrap} scroll-mt-6 py-20 lg:py-32`}>
          <div className="grid gap-10 lg:grid-cols-[1fr_1.4fr] lg:gap-20">
            <h2 className={h2}>Dükkân Etsy&apos;de, tezgâh burada</h2>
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

        <section className="bg-white">
          <div className={`${wrap} py-20 lg:py-32`}>
            <h2 className={`${h2} max-w-2xl`}>İşin ne kadarını devredersiniz?</h2>
            <div className="mt-14 grid md:grid-cols-2">
              <div className="flex flex-col border-t border-charcoal/25 py-10 md:pr-14">
                <h3 className="font-serif text-3xl">Yalnızca basımı</h3>
                <p className="mt-4 max-w-md grow leading-relaxed text-muted">
                  İlan, fiyat ve alıcı sizde kalır. Siz siparişi gönderirsiniz, figür bizden çıkar; ödeyeceğiniz tutar ve üretim durumu portalınızda yazar.
                </p>
                <Link href="/basvuru?tur=uretim" className={`${publicButton} mt-9 self-start bg-charcoal text-ivory hover:bg-charcoal-2`}>
                  Basımı devredin
                </Link>
              </div>
              <div className="flex flex-col border-t border-charcoal/25 py-10 md:border-l md:pl-14">
                <h3 className="font-serif text-3xl">Dükkânın arka odasını da</h3>
                <p className="mt-4 max-w-md grow leading-relaxed text-muted">
                  Ürün kartları, ilan taslakları, maliyet ve satış raporu için size ayrı bir panel açılır. Dümen sizde; takıldığınızda ekibimiz panele girip yardım eder.
                </p>
                <Link href="/basvuru?tur=magaza" className={`${publicButton} mt-9 self-start border border-charcoal/40 hover:border-charcoal`}>
                  Mağaza paneli isteyin
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section className={`${wrap} py-20 lg:py-32`}>
          <h2 className={`${h2} max-w-2xl`}>10 inçlik bir figür size kaça mal oluyor?</h2>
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
            <h2 className={h2}>Başvurmadan önce akla takılanlar</h2>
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
          <Image
            src="/brand/empty-plinth.webp"
            alt="Savaşçı büstü ile kedi arasında boş bir kaide"
            width={1800}
            height={900}
            sizes="(min-width: 1024px) 70rem, 100vw"
            className="mx-auto w-full max-w-[96rem] lg:absolute lg:bottom-0 lg:right-0 lg:h-full lg:w-auto"
          />
          <div className={`${wrap} relative pb-24 pt-6 lg:py-48`}>
            <h2 className={`${h2} max-w-xl`}>Ortadaki kaide boş.</h2>
            <p className="mt-5 max-w-xs text-lg leading-relaxed text-ivory/75">Sıradaki figür sizin mağazanızdan gelsin.</p>
            <div className="mt-10 flex flex-wrap gap-3">
              <Link href="/basvuru" className={`${publicButton} bg-ivory text-charcoal hover:bg-white`}>
                Kaideyi doldurun
              </Link>
              <Link href="/login" className={`${publicButton} border border-ivory/40 hover:border-ivory`}>
                Panelime gir
              </Link>
            </div>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
