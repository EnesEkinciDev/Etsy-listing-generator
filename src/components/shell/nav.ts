/**
 * Sol menü: iş akışı sırasına göre gruplanmış, mağazanın iş modeline özel.
 * Sayfa rehber şeridi (PageGuide) ve Yönetim'deki modül listesi de bu tanımı kullanır.
 */
export type BusinessType = "WALLPAPER_POD" | "FIGURE_3D";

export interface NavItem {
  href: string;
  label: string;
  /** "Bu sayfada ne yapılır?" — tek cümle, sade Türkçe. */
  hint: string;
  /** Henüz kullanılamayan (PlannedModule) modül. */
  soon?: boolean;
}

export interface NavGroup {
  /** Adım numarası; iş akışında olmayan gruplar (Müşteri işleri, Sistem) için yok. */
  step?: number;
  title: string;
  items: NavItem[];
}

const I = {
  dashboard: { href: "/", label: "Genel Bakış", hint: "Mağazanın durumu, bugünün işleri ve nereden başlayacağınız." },
  intelligence: { href: "/intelligence", label: "Pazar araştırması", hint: "Etsy/Pinterest'te neyin sattığını, anahtar kelimeleri ve rakipleri kaydedin." },
  opportunities: { href: "/opportunities", label: "Ürün fikirleri", hint: "Araştırmadan çıkan fikirleri puanlayın; iyi olanı tek tıkla ürüne dönüştürün." },
  products: { href: "/products", label: "Ürünler", hint: "Her ürünün kartı: varyasyonlar, maliyet, fiyat, dosyalar ve durum burada." },
  designStudio: { href: "/design-studio", label: "Tasarım stüdyosu", hint: "Ürün için tasarım brief'i ve promptu hazırlayın, deseni yükleyip baskıya uygunluğunu kontrol edin." },
  mockups: { href: "/mockup-studio", label: "Mockup stüdyosu", hint: "Onaylı desenden oda görselleri üretin; ilan ve Pinterest bu görselleri kullanır." },
  production: { href: "/production", label: "Baskı kataloğu", hint: "Printseekers ölçü, malzeme, maliyet ve kargo bilgileri. Fiyat hesabı buradan beslenir." },
  pricing: { href: "/pricing", label: "Fiyat hesaplayıcı", hint: "Etsy ücretleri ve maliyetle satış fiyatını ve kârı hesaplayın." },
  listings: { href: "/listings", label: "Etsy ilanları", hint: "Başlık, 13 tag, açıklama ve görsel sırasını hazırlayın; onaylayıp Etsy'ye aktarın." },
  pinterest: { href: "/pinterest", label: "Pinterest", hint: "Ürün için pin içerikleri hazırlayın, onaylayın ve sonuçlarını takip edin." },
  analytics: { href: "/analytics", label: "Satış verisi", hint: "Etsy sipariş ve trafik CSV'lerini içe aktarın; Genel Bakış bu veriyle dolar." },
  automations: { href: "/automations", label: "Otomasyonlar", hint: "Planlanan modül: tekrarlayan işlerin otomatik yapılması.", soon: true },
  clients: { href: "/clients", label: "Müşteriler", hint: "Üretim yaptığınız müşteriler, siparişleri, fiyat listeleri ve kazançları." },
  applications: { href: "/admin/basvurular", label: "Başvurular", hint: "Kayıt başvurularını onaylayın: Studio OS kullanıcısı kendi mağazasını kurar, üretim müşterisi portal daveti alır." },
  clientOrders: { href: "/client-orders", label: "Müşteri siparişleri", hint: "Tüm müşterilerin siparişleri tek listede: müşteri, durum ve boya göre filtreleyin, durumu güncelleyin." },
  sizes: { href: "/sizes", label: "Boyutlar & maliyet", hint: "Figür boylarını ekleyin, her boy için maliyet kalemlerini ve müşteri fiyatını girin." },
  materials: { href: "/materials", label: "Malzemeler", hint: "Reçine, filament, boya ve sarfların paket fiyatları; birim fiyat ve boy maliyeti buradan hesaplanır." },
  settings: { href: "/settings", label: "Ayarlar", hint: "Marka, mağazalar, üretim ücretleri ve entegrasyon anahtarları." },
  prompts: { href: "/prompts", label: "AI promptları", hint: "“AI ile oluştur”un ilan yazarken izlediği talimatlar: duvar kâğıdı ve 3D yan yana." },
  admin: { href: "/admin", label: "Yönetim", hint: "Ekip üyeleri, hangi modülü kimin kullanacağı ve özel yetkiler (fiyat, prompt)." },
} satisfies Record<string, NavItem>;

const SYSTEM: NavGroup = { title: "Sistem", items: [I.settings, I.prompts, I.admin, I.applications] };

export const NAV_GROUPS: Record<BusinessType, NavGroup[]> = {
  WALLPAPER_POD: [
    { title: "Başlangıç", items: [I.dashboard] },
    { step: 1, title: "Araştır", items: [I.intelligence, I.opportunities] },
    { step: 2, title: "Tasarla & üret", items: [I.products, I.designStudio, I.mockups, I.production] },
    { step: 3, title: "Yayınla & tanıt", items: [I.pricing, I.listings, I.pinterest] },
    { step: 4, title: "Ölç", items: [I.analytics, I.automations] },
    { title: "Müşteri işleri", items: [I.clients, I.clientOrders] },
    SYSTEM,
  ],
  FIGURE_3D: [
    { title: "Başlangıç", items: [I.dashboard] },
    { step: 1, title: "Ürün hazırla", items: [I.products, I.pricing] },
    { step: 2, title: "Yayınla & tanıt", items: [I.listings, I.pinterest] },
    { step: 3, title: "Müşteri üretimi", items: [I.clientOrders, I.clients, I.sizes, I.materials] },
    { step: 4, title: "Ölç", items: [I.analytics, I.automations] },
    { title: "Araştırma", items: [I.intelligence, I.opportunities] },
    SYSTEM,
  ],
};

/** Tüm menü öğeleri (yetki filtresi için, sırasız). */
export const NAV: NavItem[] = Object.values(I);

const under = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/"));

/** Yolu kapsayan en uzun menü adresi (ör. /clients/basvurular, /clients'ı değil kendini seçer). */
export function activeNavHref(hrefs: string[], pathname: string): string | null {
  let best: string | null = null;
  for (const h of hrefs) if (under(pathname, h) && (best === null || h.length > best.length)) best = h;
  return best;
}

export interface NavLocation {
  group: NavGroup;
  item: NavItem;
  /** Akıştaki bir sonraki (görünür, kullanılabilir) sayfa. */
  next: { group: NavGroup; item: NavItem } | null;
}

/** Bir yolun menüdeki yeri ve iş akışındaki sonraki adım. Menüde olmayan yollar için null. */
export function locateNav(type: BusinessType, pathname: string, hidden: string[] = []): NavLocation | null {
  const flat = NAV_GROUPS[type].flatMap((group) => group.items.filter((item) => !hidden.includes(item.href)).map((item) => ({ group, item })));
  const target = activeNavHref(flat.map((f) => f.item.href), pathname);
  const idx = flat.findIndex(({ item }) => item.href === target);
  if (idx < 0) return null;
  const { group, item } = flat[idx];
  const after = flat.slice(idx + 1).find((f) => f.group.step !== undefined && !f.item.soon);
  return { group, item, next: group.step !== undefined && after ? after : null };
}
