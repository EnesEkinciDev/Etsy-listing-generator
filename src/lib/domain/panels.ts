/**
 * Tek giriş, iki görünüm: hangi panelin açılacağı e-postaya tanımlı yetkiden çıkar.
 * Saf mantık; giriş yönlendirmesi, Ana panel → Kullanıcılar ekranı ve testler kullanır.
 *
 * MAIN   : ana panel yetkisi (platform_accounts.is_admin) → ajans yönetimi + ayarlar
 * SHOP   : mağaza üyesi → mağaza paneli (rol ve modül yetkileriyle)
 * PORTAL : üretim müşterisi → müşteri portalı
 * SETUP  : davetli ama henüz mağazası yok → ilk mağazasını kurar
 * NONE   : hiçbir yetkisi yok
 */
export const MAIN_PANEL_PATH = "/ana-panel";

export const PANELS = ["MAIN", "SHOP", "PORTAL", "SETUP", "NONE"] as const;
export type Panel = (typeof PANELS)[number];

export const PANEL_LABELS: Record<Panel, string> = {
  MAIN: "Ana panel",
  SHOP: "Kullanıcı paneli",
  PORTAL: "Müşteri portalı",
  SETUP: "Mağaza kurulumu",
  NONE: "Yetki yok",
};

export interface PanelInput {
  mainAccess: boolean;
  shopCount: number;
  portalClientCount: number;
  /** Mağazasız davetli (platform_accounts kaydı var). */
  canCreateShop: boolean;
}

/** Girişte açılan panel. Birden fazla yetki varsa en geniş olan kazanır. */
export function panelFor(a: PanelInput): Panel {
  if (a.mainAccess) return "MAIN";
  if (a.shopCount > 0) return "SHOP";
  if (a.portalClientCount > 0) return "PORTAL";
  return a.canCreateShop ? "SETUP" : "NONE";
}

/**
 * Bu hesaba ana panel yetkisi verilebilir mi. Yalnızca üretim müşterisi olan hesaplar
 * dışarıda kalır: ana panel tüm mağazaları açar, müşteri ve ekip hesapları ayrı tutulur.
 */
export const canReceiveMainAccess = (a: Omit<PanelInput, "mainAccess">) => a.shopCount > 0 || a.portalClientCount === 0;
