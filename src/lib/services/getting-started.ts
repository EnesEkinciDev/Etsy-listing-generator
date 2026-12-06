import "server-only";
/**
 * Genel Bakış'taki "Nereden başlamalı?" rehberi. Adımlar mağazanın iş modeline göre
 * sıralanır; her adımın tamamlanıp tamamlanmadığı sistemdeki GERÇEK kayıtlardan okunur
 * (demo kayıtlar sayılmaz). Yetkisi olmayan modüllerin adımları gösterilmez.
 */
import type { Repository } from "@/lib/data/repository";
import { figureSettingsOf } from "@/lib/domain/figures";
import type { BusinessType } from "@/components/shell/nav";

export interface StartStep {
  title: string;
  detail: string;
  href: string;
  done: boolean;
}

export async function buildGettingStarted(repo: Repository, type: BusinessType, canOpen: (href: string) => boolean): Promise<StartStep[]> {
  const has = async (e: Parameters<Repository["list"]>[0]) => (await repo.list(e, { limit: 1 })).length > 0;
  const since = new Date(Date.now() - 3650 * 86_400_000).toISOString();
  const [products, fees, brand, orders, listings, pins] = await Promise.all([
    repo.listProducts({}),
    repo.getActiveFeeSchedule(),
    repo.getBrandSettings(),
    repo.listOrders({ sinceIso: since, includeDemo: false }),
    has("listingVersions"),
    has("pinterestContent"),
  ]);
  const realProducts = products.filter((p) => p.origin !== "DEMO" && p.status !== "ARCHIVED");
  const feesOk = fees.verification === "VERIFIED";

  let steps: StartStep[];
  if (type === "FIGURE_3D") {
    const fs = figureSettingsOf(brand);
    const [variants, clients, priceRules, aiListings] = await Promise.all([has("figureVariants"), has("figureClients"), has("clientPriceRules"), has("figureListingAi")]);
    steps = [
      {
        title: "Atölye oranlarını girin",
        detail: "Reçine/PLA, makine ve işçilik oranları girilmeden figür maliyeti hesaplanamaz.",
        href: "/settings/figures",
        done: fs.resinCostPerMl !== null || fs.plaCostPerGram !== null,
      },
      { title: "İlk figürü ekleyin", detail: "Ürünler → Yeni ürün. SKU otomatik atanır.", href: "/products/new", done: realProducts.length > 0 },
      { title: "Boy ve bitiş varyasyonlarını kurun", detail: "Ürün sayfasındaki Figür sekmesinden boy × bitiş seçeneklerini ve maliyeti girin.", href: "/products", done: variants },
      { title: "Etsy ilan metnini hazırlayın", detail: "Ürün sayfası → İlan sekmesi: başlık, tag ve açıklama.", href: "/listings", done: listings || aiListings },
      { title: "Pinterest pini hazırlayın", detail: "Ürün görselinden pin metni oluşturup zamanlayın.", href: "/pinterest", done: pins },
      { title: "Müşteri ve fiyat listesi ekleyin", detail: "Üretim yaptığınız kişileri ekleyin; fiyat listesiyle siparişte ödeyecekleri tutar otomatik hesaplanır.", href: "/clients", done: clients && priceRules },
      { title: "Satış verisini içe aktarın", detail: "Etsy sipariş CSV'sini yükleyin; Genel Bakış'taki sayılar dolsun.", href: "/analytics", done: orders.length > 0 },
    ];
  } else {
    const [evidence, opportunities, qc, mockups] = await Promise.all([has("marketResearch"), has("opportunities"), has("qcResults"), has("mockupAssets")]);
    steps = [
      { title: "Etsy ücret tablosunu doğrulayın", detail: "Kâr hesapları doğru ücretlerle yapılsın (Ayarlar → Üretim & ücretler).", href: "/settings/production", done: feesOk },
      { title: "Pazar araştırması kaydı girin", detail: "Etsy/Pinterest'te gördüğünüz satış kanıtı, anahtar kelime veya rakip.", href: "/intelligence", done: evidence },
      { title: "Bir ürün fikri puanlayın", detail: "Kanıtlara bağlı fikir oluşturun; iyi puan alanı ürüne dönüştürün.", href: "/opportunities/new", done: opportunities },
      { title: "Ürünü oluşturun", detail: "Fikirden ya da doğrudan Ürünler → Yeni ürün ile.", href: "/products/new", done: realProducts.length > 0 },
      { title: "Deseni yükleyip baskı kontrolünden geçirin", detail: "Tasarım stüdyosunda brief, prompt, desen yükleme ve kalite kontrolü.", href: "/design-studio", done: qc },
      { title: "Mockup üretin", detail: "Boş oda görseline deseni yerleştirip onaylayın.", href: "/mockup-studio", done: mockups },
      { title: "Etsy ilanını hazırlayın", detail: "Başlık, 13 tag, açıklama ve görsel sırası; onaylayıp dışa aktarın.", href: "/listings", done: listings },
      { title: "Pinterest pini hazırlayın", detail: "Onaylı mockup'tan pin metni oluşturup zamanlayın.", href: "/pinterest", done: pins },
      { title: "Satış verisini içe aktarın", detail: "Etsy sipariş CSV'sini yükleyin; Genel Bakış'taki sayılar dolsun.", href: "/analytics", done: orders.length > 0 },
    ];
  }
  return steps.filter((s) => canOpen(s.href));
}
