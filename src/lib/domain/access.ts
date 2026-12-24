/**
 * Ekip yetkileri: panel modülleri ve kimin hangisine erişebileceği.
 * Saf mantık; hem proxy.ts (her istek) hem sunucu bileşenleri/eylemleri kullanır.
 *
 * Kural: OWNER her modülü ve Yönetim alanını görür. Diğer üyeler için
 * `modules = null` → tüm modüller (Yönetim hariç); dizi → yalnızca listelenenler.
 * VIEWER rolü veritabanında (RLS) yazamaz; modül yetkisi bunun üzerine eklenir.
 */

import { figureFirst, type BusinessType } from "./shops";

export const MODULES = [
  { key: "dashboard", label: "Genel Bakış", href: "/" },
  { key: "intelligence", label: "Pazar araştırması", href: "/intelligence" },
  { key: "opportunities", label: "Ürün fikirleri", href: "/opportunities" },
  { key: "products", label: "Ürünler", href: "/products" },
  { key: "design-studio", label: "Tasarım stüdyosu", href: "/design-studio" },
  { key: "production", label: "Baskı kataloğu", href: "/production" },
  { key: "mockup-studio", label: "Mockup stüdyosu", href: "/mockup-studio" },
  { key: "listings", label: "Etsy ilanları", href: "/listings" },
  { key: "pricing", label: "Fiyat hesaplayıcı", href: "/pricing" },
  { key: "pinterest", label: "Pinterest", href: "/pinterest" },
  { key: "analytics", label: "Satış verisi", href: "/analytics" },
  { key: "automations", label: "Otomasyonlar", href: "/automations" },
  { key: "settings", label: "Ayarlar", href: "/settings" },
  { key: "clients", label: "Müşteriler", href: "/clients" },
] as const;

export type ModuleKey = (typeof MODULES)[number]["key"];
export const MODULE_KEYS = MODULES.map((m) => m.key) as ModuleKey[];
export const isModuleKey = (v: string): v is ModuleKey => (MODULE_KEYS as string[]).includes(v);

export const ROLES = ["OWNER", "EDITOR", "VIEWER"] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_LABELS: Record<Role, string> = {
  OWNER: "Sahip (her şey + Yönetim)",
  EDITOR: "Düzenleyici (okur ve yazar)",
  VIEWER: "İzleyici (yalnızca okur)",
};

/**
 * Modüllerden bağımsız, açıkça verilmesi gereken özel yetkiler. `modules = null`
 * (tüm modüller) bunları KAPSAMAZ; sahip (OWNER) her zaman hepsine sahiptir.
 */
export const PERMISSIONS = [
  {
    key: "price-management",
    label: "Fiyat yönetimi",
    description: "Müşteri fiyat listesini (varsayılan ve müşteriye özel fiyatlar) ekler, değiştirir, siler, siparişe elle tutar girer ve Fiyat & maliyet tablosundaki satış fiyatlarını değiştirir. Diğer üyeler fiyat listesini yalnızca görür ve uygular.",
  },
  {
    key: "prompt-management",
    label: "Prompt yönetimi",
    description: "AI promptları sayfasını açar ve bu mağazanın AI ilan talimatını (duvar kâğıdı veya 3D figür) düzenler. Diğer üyeler “AI ile oluştur”u kullanır ama talimatı değiştiremez.",
  },
] as const;
export type PermissionKey = (typeof PERMISSIONS)[number]["key"];
export const PERMISSION_KEYS = PERMISSIONS.map((p) => p.key) as PermissionKey[];
export const isPermissionKey = (v: string): v is PermissionKey => (PERMISSION_KEYS as string[]).includes(v);

export interface MemberAccess {
  workspaceId: string;
  role: Role;
  /** null = tüm modüller. */
  modules: ModuleKey[] | null;
  /** Açıkça verilen özel yetkiler (sahip için önemsiz: her şeye sahiptir). */
  permissions: PermissionKey[];
  /** Üye değil; platform yöneticisi olarak müşteri mağazasında (sahip yetkisiyle). */
  viaPlatformAdmin?: boolean;
}

export function hasPermission(member: { role: Role; permissions?: PermissionKey[] } | null, p: PermissionKey): boolean {
  if (!member) return false;
  // İzleyici veritabanında yazamaz; yazma gerektiren yetkiyi de kullanamaz.
  if (member.role === "OWNER") return true;
  if (member.role === "VIEWER") return false;
  return (member.permissions ?? []).includes(p);
}

/** Formdan gelen yetki listesini temizler (bilinmeyenler atılır, tekrar yok). */
export function normalizePermissions(input: string[]): PermissionKey[] {
  const set = new Set(input.filter(isPermissionKey));
  return PERMISSION_KEYS.filter((k) => set.has(k));
}

/** Yönetim alanı (ekip + yetkiler) — yalnızca sahipler. */
export const ADMIN_PREFIX = "/admin";
/** Müşteri portalı — ekip modüllerinden bağımsız. */
export const PORTAL_PREFIX = "/portal";

/** Bir modüle değil, özel yetkiye bağlı sayfalar. */
const PERMISSION_PATHS: [string, PermissionKey][] = [["/prompts", "prompt-management"]];

/** Modüle bağlı olmayan, oturumlu her ekip üyesinin açabileceği yollar. */
// /ana-panel sayfaları ana panel yetkisi kontrolünü kendileri yapar (mağaza üyeliğinden bağımsız).
const OPEN_PATHS = ["/erisim-yok", "/sifre-belirle", "/api/csv-templates", "/kurulum", "/ana-panel", "/platform"];

/** API rotaları → modül. Listede olmayan API rotaları herkese açık değildir: en yakın modül seçilir. */
const API_MODULES: [string, ModuleKey, ModuleKey?][] = [
  // Müşteri üretimi sayfaları (modül href'i /clients altında değil)
  ["/client-orders", "clients"],
  ["/sizes", "clients", "products"],
  ["/materials", "clients", "products"],
  ["/channels", "listings"],
  ["/api/channels", "listings"],
  ["/api/listings", "listings"],
  ["/api/export", "listings"],
  ["/api/mockups", "mockup-studio"],
  ["/api/mockup-templates", "mockup-studio"],
  ["/api/artwork", "products"],
  ["/api/clients", "clients"],
];

export type PathRequirement =
  | { kind: "open" }
  | { kind: "admin" }
  | { kind: "portal" }
  | { kind: "permission"; permission: PermissionKey }
  /** `alt`: bu modül de yeterlidir (iki bölümün ortak sayfaları). */
  | { kind: "module"; module: ModuleKey; alt?: ModuleKey };

const under = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

/** Bir yolun hangi yetkiyi gerektirdiği. */
export function requirementFor(pathname: string): PathRequirement {
  if (OPEN_PATHS.some((p) => under(pathname, p))) return { kind: "open" };
  if (under(pathname, ADMIN_PREFIX)) return { kind: "admin" };
  if (under(pathname, PORTAL_PREFIX)) return { kind: "portal" };
  for (const [prefix, p] of PERMISSION_PATHS) if (under(pathname, prefix)) return { kind: "permission", permission: p };
  for (const [prefix, m, alt] of API_MODULES) if (under(pathname, prefix)) return { kind: "module", module: m, ...(alt && { alt }) };
  if (pathname === "/" || pathname === "") return { kind: "module", module: "dashboard" };
  for (const m of MODULES) if (m.href !== "/" && under(pathname, m.href)) return { kind: "module", module: m.key };
  // Bilinmeyen yollar (404 vb.) yalnızca genel bakış yetkisi olanlara.
  return { kind: "module", module: "dashboard" };
}

export function canUseModule(member: Pick<MemberAccess, "role" | "modules"> | null, m: ModuleKey): boolean {
  if (!member) return false;
  if (member.role === "OWNER" || member.modules === null) return true;
  return member.modules.includes(m);
}

export const isAdmin = (member: Pick<MemberAccess, "role"> | null) => member?.role === "OWNER";

export function allowedModules(member: Pick<MemberAccess, "role" | "modules"> | null): ModuleKey[] {
  return MODULE_KEYS.filter((k) => canUseModule(member, k));
}

/** Yetkisiz bir yola gelen üyeyi nereye göndereceğimiz: ilk izinli modül. */
export function landingPath(member: Pick<MemberAccess, "role" | "modules"> | null): string {
  const first = MODULES.find((m) => canUseModule(member, m.key));
  return first ? first.href : "/erisim-yok";
}

export function isPathAllowed(member: (Pick<MemberAccess, "role" | "modules"> & { permissions?: PermissionKey[] }) | null, pathname: string): boolean {
  const req = requirementFor(pathname);
  if (req.kind === "open" || req.kind === "portal") return true;
  if (req.kind === "admin") return isAdmin(member);
  if (req.kind === "permission") return hasPermission(member, req.permission);
  return canUseModule(member, req.module) || (req.alt !== undefined && canUseModule(member, req.alt));
}

/**
 * Etkin mağaza seçimi (shops.ts → getActiveShop ile aynı kural): çerezdeki mağaza
 * üyelikler arasındaysa o; değilse sabitlenen (SUPABASE_WORKSPACE_ID); yoksa en eski
 * 3D figür mağazası, o da yoksa en eski mağaza.
 */
export function pickActiveWorkspace<T extends { workspaceId: string; createdAt: string; businessType?: BusinessType }>(
  memberships: T[],
  cookieId: string | undefined,
  pinnedId: string | undefined,
): T | null {
  if (memberships.length === 0) return null;
  const sorted = figureFirst([...memberships].sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
  return sorted.find((m) => m.workspaceId === cookieId) ?? sorted.find((m) => m.workspaceId === pinnedId) ?? sorted[0];
}

/** Formdan gelen modül listesini temizler; hepsi seçiliyse null (= tümü) döner. */
export function normalizeModules(input: string[]): ModuleKey[] | null {
  const set = new Set(input.filter(isModuleKey));
  if (MODULE_KEYS.every((k) => set.has(k))) return null;
  return MODULE_KEYS.filter((k) => set.has(k));
}
