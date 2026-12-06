export interface NavItem {
  href: string;
  label: string;
  phase: number;
}

/** Spec §32 sol navigasyon. phase > 1: modül henüz kullanılamıyor (o fazda gelecek). 1: kullanılabilir. */
export const NAV: NavItem[] = [
  { href: "/", label: "Genel Bakış", phase: 1 },
  { href: "/intelligence", label: "İstihbarat", phase: 1 },
  { href: "/opportunities", label: "Fırsatlar", phase: 1 },
  { href: "/products", label: "Ürünler", phase: 1 },
  { href: "/design-studio", label: "Design Studio", phase: 1 },
  { href: "/production", label: "Üretim kataloğu", phase: 1 },
  { href: "/mockup-studio", label: "Mockup Studio", phase: 1 },
  { href: "/listings", label: "İlanlar", phase: 1 },
  { href: "/pricing", label: "Fiyatlandırma", phase: 1 },
  { href: "/pinterest", label: "Pinterest", phase: 1 },
  { href: "/analytics", label: "Analitik", phase: 1 },
  { href: "/automations", label: "Otomasyonlar", phase: 8 },
  { href: "/clients", label: "Müşteriler", phase: 1 },
  { href: "/settings", label: "Ayarlar", phase: 1 },
  { href: "/prompts", label: "AI promptları", phase: 1 },
  { href: "/admin", label: "Yönetim", phase: 1 },
];
