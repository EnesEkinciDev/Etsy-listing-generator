/**
 * Sol menü: 7 ana bölüm. Her bölümün alt sayfaları sayfanın üstünde sekme olarak görünür
 * (SectionTabs). Adresler (URL) ve modül yetkileri değişmedi; yalnızca gruplama sadeleşti.
 * Yönetim'deki modül listesi de bu tanımdaki etiketleri kullanır.
 */
export type BusinessType = "WALLPAPER_POD" | "FIGURE_3D";

export interface NavItem {
  href: string;
  label: string;
  /** "Bu sayfada ne yapılır?" — tek cümle, sade Türkçe. */
  hint: string;
  /** Henüz kullanılamayan (PlannedModule) modül. */
  soon?: boolean;
  /** Sekmede gösterilecek kısa ad (yoksa label). */
  tab?: string;
}

export interface NavSection {
  key: string;
  label: string;
  /** Bölümün tek cümlelik özeti (menüde ipucu). */
  hint: string;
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
  imageListing: { href: "/listings/new", label: "İlan oluştur", hint: "Ürün eklemeden görselden ilan: görseli yükleyin, AI inceleyip kural setine göre ilanı yazar." },
  channels: { href: "/channels", label: "Satış kanalları", hint: "Etsy, Shopify ve diğer kanallar: ürünler nerede yayında, kanal ücretleri ve fiyat farkı." },
  pinterest: { href: "/pinterest", label: "Pinterest", hint: "Ürün için pin içerikleri hazırlayın, onaylayın ve sonuçlarını takip edin." },
  analytics: { href: "/analytics", label: "Satış verisi", hint: "Etsy sipariş ve trafik CSV'lerini içe aktarın; Genel Bakış bu veriyle dolar." },
  automations: { href: "/automations", label: "Otomasyonlar", hint: "Planlanan modül: tekrarlayan işlerin otomatik yapılması.", soon: true },
  clients: { href: "/clients", label: "Müşteriler", hint: "Üretim yaptığınız müşteriler, siparişleri, fiyat listeleri ve kazançları." },
  applications: { href: "/admin/basvurular", label: "Başvurular", hint: "Kayıt başvurularını onaylayın: mağaza sahibi kendi mağazasını kurar, üretim müşterisi portal daveti alır." },
  clientOrders: { href: "/client-orders", label: "Müşteri siparişleri", hint: "Tüm müşterilerin siparişleri tek listede: müşteri, durum ve boya göre filtreleyin, durumu güncelleyin." },
  sizes: { href: "/sizes", label: "Fiyat & maliyet", hint: "Her boy için boyasız ve boyalı üretim, işçilik, ambalaj, kargo ve satış fiyatını tek tabloda düzenleyin." },
  materials: { href: "/materials", label: "Malzemeler", hint: "Reçine, filament, boya ve sarfların paket fiyatları; birim fiyat ve boy maliyeti buradan hesaplanır." },
  settings: { href: "/settings", label: "Ayarlar", tab: "Mağaza & anahtarlar", hint: "Marka, mağazalar, üretim ücretleri ve entegrasyon anahtarları." },
  prompts: { href: "/prompts", label: "AI promptları", hint: "“AI ile oluştur”un ilan yazarken izlediği talimatlar: duvar kâğıdı ve 3D yan yana." },
  admin: { href: "/admin", label: "Yönetim", tab: "Mağaza ekibi", hint: "Ekip üyeleri, hangi modülü kimin kullanacağı ve özel yetkiler (fiyat, prompt)." },
} satisfies Record<string, NavItem>;

const S = {
  dashboard: { key: "dashboard", label: "Genel Bakış", hint: "Mağazanın durumu ve bugünün işleri.", items: [I.dashboard] },
  research: { key: "research", label: "Araştırma", hint: "Neyin sattığını bulun, fikirleri puanlayın.", items: [I.intelligence, I.opportunities] },
  products: {
    key: "products",
    label: "Ürünler",
    hint: "Ürün kartları, tasarım, mockup ve fiyat.",
    items: [I.products, I.sizes, I.materials, I.designStudio, I.mockups, I.pricing],
  },
  marketing: { key: "marketing", label: "Pazarlama", hint: "İlanlar, satış kanalları ve Pinterest pinleri.", items: [I.listings, I.imageListing, I.channels, I.pinterest] },
  clients: {
    key: "clients",
    label: "Müşteriler",
    hint: "Üretim yaptığınız müşteriler, siparişleri ve fiyatları.",
    items: [I.clientOrders, I.clients],
  },
  reports: { key: "reports", label: "Raporlar", hint: "Satış ve trafik verisi.", items: [I.analytics, I.automations] },
  settings: {
    key: "settings",
    label: "Ayarlar",
    hint: "Mağaza, katalog, AI talimatları, ekip ve başvurular.",
    items: [I.settings, I.production, I.prompts, I.admin, I.applications],
  },
} satisfies Record<string, NavSection>;

/** Menü bölümleri, iş modeline göre sıralı. Gizli (iş modeline uymayan / yetkisiz) sayfalar ekranda süzülür. */
export const NAV_SECTIONS: Record<BusinessType, NavSection[]> = {
  WALLPAPER_POD: [S.dashboard, S.research, S.products, S.marketing, S.clients, S.reports, S.settings],
  FIGURE_3D: [S.dashboard, S.products, S.marketing, S.clients, S.reports, S.research, S.settings],
};

/**
 * Ana panel (ajans) menüsü: yalnızca ana panel yetkisi olan e-postaya, mağaza menüsünün
 * üstünde gösterilir. Aynı kabuk ve aynı giriş; yetkisi olmayan bu bölümü hiç görmez.
 */
export const AGENCY_NAV: NavItem[] = [
  { href: "/ana-panel", label: "Ajans özeti", hint: "Tüm mağazalar, bekleyen başvurular ve açık müşteri siparişleri." },
  { href: "/ana-panel/magazalar", label: "Tüm mağazalar", hint: "Her müşteri mağazası; paneli tek tıkla açılır." },
  { href: "/ana-panel/fiyatlar", label: "Figür fiyatları", hint: "Mağaza seçin; boy ve boyama durumuna göre maliyet ve fiyatları düzenleyin." },
  { href: "/admin/basvurular", label: "Başvurular", hint: "Yeni müşteri başvurularını onaylayın." },
  { href: "/ana-panel/kullanicilar", label: "Kullanıcılar & yetkiler", hint: "Hangi e-posta hangi paneli görür." },
  { href: "/ana-panel/ayarlar", label: "Ana ayarlar", hint: "Bütün mağazalara yansıyan varsayılanlar." },
];

/** Yol bir ana panel sayfasıysa menüdeki adresi, değilse null. */
export const agencyHref = (pathname: string) => activeNavHref(AGENCY_NAV.map((i) => i.href), pathname);

/** Tüm menü öğeleri (yetki filtresi için, sırasız). */
export const NAV: NavItem[] = Object.values(I);

const under = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/"));

/** Yolu kapsayan en uzun menü adresi (ör. /clients/basvurular, /clients'ı değil kendini seçer). */
export function activeNavHref(hrefs: string[], pathname: string): string | null {
  let best: string | null = null;
  for (const h of hrefs) if (under(pathname, h) && (best === null || h.length > best.length)) best = h;
  return best;
}

export interface SectionLocation {
  section: NavSection;
  /** Bölümün görünür (gizli olmayan) sayfaları; sekmeler bunlardır. */
  items: NavItem[];
  item: NavItem;
}

/** Görünür sayfaları olan bölümler (menü). */
export function visibleSections(type: BusinessType, hidden: string[] = []): { section: NavSection; items: NavItem[] }[] {
  return NAV_SECTIONS[type]
    .map((section) => ({ section, items: section.items.filter((i) => !hidden.includes(i.href) && !i.soon) }))
    .filter((s) => s.items.length > 0);
}

/** Bir yolun hangi bölümde ve hangi sekmede olduğu. Menüde olmayan yollar için null. */
export function locateSection(type: BusinessType, pathname: string, hidden: string[] = []): SectionLocation | null {
  const sections = visibleSections(type, hidden);
  const target = activeNavHref(sections.flatMap((s) => s.items.map((i) => i.href)), pathname);
  if (!target) return null;
  for (const s of sections) {
    const item = s.items.find((i) => i.href === target);
    if (item) return { section: s.section, items: s.items, item };
  }
  return null;
}
