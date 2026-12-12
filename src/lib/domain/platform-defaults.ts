/**
 * Platform varsayılanları: platform yöneticisinin belirlediği ana ayarlar.
 * Mağaza kendi değerini kaydetmediyse geçerlidir (canlı miras); yönetici değiştirince
 * bütün müşteri mağazalarına yansır. Mağaza kendi değerini kaydederse "özel" olur.
 */
import type { BusinessType } from "./shops";

export const PLATFORM_DEFAULT_KEYS = ["LISTING_PROMPT", "FEE_SCHEDULE"] as const;
export type PlatformDefaultKey = (typeof PLATFORM_DEFAULT_KEYS)[number];
export type PlatformScope = "ALL" | BusinessType;

export interface PlatformDefault<T = Record<string, unknown>> {
  key: PlatformDefaultKey;
  scope: PlatformScope;
  value: T;
  updatedBy: string | null;
  updatedAt: string;
}

/** Bir ayarın etkin değeri nereden geliyor. */
export type SettingSource = "SHOP" | "PLATFORM" | "SYSTEM";

export const SETTING_SOURCE_LABELS: Record<SettingSource, string> = {
  SHOP: "Bu mağazaya özel",
  PLATFORM: "Platform varsayılanı",
  SYSTEM: "Sistem varsayılanı",
};

/** Miras zinciri: mağaza → platform → sistem. Boş/geçersiz değer atlanır. */
export function pickSetting<T>(shop: T | null | undefined, platform: T | null | undefined, system: T, valid: (v: T) => boolean = () => true): { value: T; source: SettingSource } {
  if (shop !== null && shop !== undefined && valid(shop)) return { value: shop, source: "SHOP" };
  if (platform !== null && platform !== undefined && valid(platform)) return { value: platform, source: "PLATFORM" };
  return { value: system, source: "SYSTEM" };
}

/** Ücret tablosu kaynağı (marka ayarlarında). Varsayılan: platform tablosu varsa o. */
export type FeeSource = "PLATFORM" | "OWN";
