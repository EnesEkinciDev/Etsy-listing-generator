/**
 * Panelden girilebilen entegrasyon alanlarının kataloğu.
 * Bu dosya DEĞER içermez; yalnızca alan adları, etiketler ve doğrulama
 * kuralları vardır. Bu yüzden istemci bileşenleri de içe aktarabilir.
 */

export const INTEGRATION_KEYS = [
  "anthropic",
  "etsy",
  "openai",
  "imageProvider",
  "pinterest",
  "make",
  "printseekers",
  "imageWorker",
] as const;
export type IntegrationKey = (typeof INTEGRATION_KEYS)[number];

export type FieldKind = "secret" | "text" | "url";

export interface IntegrationField {
  /** Ortam değişkeniyle aynı ad: panelde girilmemişse bu değişkene düşülür. */
  name: string;
  label: string;
  kind: FieldKind;
  /** Sağlayıcının kendi panelindeki adı / nereden alınacağı. */
  hint?: string;
  /** Yalnızca biçim kontrolü (canlı doğrulama değildir). */
  pattern?: RegExp;
  patternMessage?: string;
  /**
   * "account": tüm mağazalarda ortak (ör. tek Etsy geliştirici uygulaması birden çok
   * mağazaya bağlanır). "shop": her mağazaya özel (ör. Etsy shop_id). Varsayılan "account".
   */
  scope?: FieldScope;
}

export type FieldScope = "account" | "shop";
export const FIELD_SCOPE_LABELS: Record<FieldScope, string> = {
  account: "Tüm mağazalarda ortak",
  shop: "Bu mağazaya özel",
};

export interface IntegrationDefinition {
  key: IntegrationKey;
  name: string;
  purpose: string;
  phase: number;
  fields: IntegrationField[];
  note?: string;
  /** Yalnızca bu iş modelindeki mağazalarda gösterilir (yoksa hepsinde). */
  onlyFor?: import("@/lib/domain/shops").BusinessType;
}

export const INTEGRATIONS: IntegrationDefinition[] = [
  {
    key: "anthropic",
    name: "Claude API",
    purpose: "Brief, listing metni ve analiz agent'ları",
    phase: 2,
    fields: [
      {
        name: "ANTHROPIC_API_KEY",
        label: "API anahtarı",
        kind: "secret",
        hint: "console.anthropic.com → API Keys. Genellikle “sk-ant-” ile başlar.",
        pattern: /^sk-ant-[A-Za-z0-9_-]{10,}$/,
        patternMessage: "Claude API anahtarı “sk-ant-” ile başlamalı.",
      },
    ],
  },
  {
    key: "etsy",
    name: "Etsy Open API v3",
    purpose: "Mağaza verisi, draft listing (OAuth gerekir)",
    phase: 2,
    note: "Yayınlama her zaman kullanıcı onayı ister. Anahtarlar Etsy geliştirici uygulamasından (etsy.com/developers/your-apps) alınır.",
    fields: [
      { name: "ETSY_API_KEY", label: "Keystring", kind: "secret", hint: "Uygulama sayfasındaki “Keystring”." },
      { name: "ETSY_SHARED_SECRET", label: "Shared secret", kind: "secret", hint: "Uygulama sayfasındaki “Shared secret”." },
      {
        name: "ETSY_SHOP_ID",
        label: "Mağaza ID",
        kind: "text",
        hint: "Sayısal shop_id. Gizli değildir. Her mağaza kendi ID'sini taşır; keystring ve shared secret tüm mağazalarda ortaktır.",
        scope: "shop",
        pattern: /^\d{1,20}$/,
        patternMessage: "Mağaza ID yalnızca rakamlardan oluşmalı.",
      },
    ],
  },
  {
    key: "openai",
    name: "OpenAI API (opsiyonel)",
    purpose: "Alternatif metin/görsel sağlayıcı",
    phase: 3,
    fields: [{ name: "OPENAI_API_KEY", label: "API anahtarı", kind: "secret" }],
  },
  {
    key: "imageProvider",
    name: "Görsel üretim sağlayıcısı",
    purpose: "Desen ve boş oda üretimi",
    phase: 3,
    fields: [
      {
        name: "IMAGE_PROVIDER",
        label: "Sağlayıcı adı",
        kind: "text",
        hint: "Örn. openai, replicate, fal. Gizli değildir.",
        pattern: /^[a-z0-9_-]{2,40}$/,
        patternMessage: "Sağlayıcı adı küçük harf, rakam, - veya _ içermeli.",
      },
      { name: "IMAGE_PROVIDER_API_KEY", label: "API anahtarı", kind: "secret" },
    ],
  },
  {
    key: "pinterest",
    name: "Pinterest API",
    purpose: "Trend ve pin yayınlama",
    phase: 6,
    fields: [
      { name: "PINTEREST_APP_ID", label: "App ID", kind: "text", pattern: /^\d{1,30}$/, patternMessage: "App ID yalnızca rakamlardan oluşmalı." },
      { name: "PINTEREST_APP_SECRET", label: "App secret", kind: "secret" },
    ],
  },
  {
    key: "make",
    name: "Make.com",
    purpose: "Otomasyon webhook'ları",
    phase: 6,
    // Webhook URL'si kendisi bir yetki belgesidir; gizli tutulur.
    fields: [{ name: "MAKE_WEBHOOK_URL", label: "Webhook URL", kind: "url", hint: "https:// ile başlamalı. Gizli tutulur.", scope: "shop" }],
  },
  {
    key: "printseekers",
    name: "Printseekers",
    purpose: "Üretim maliyet kataloğu",
    onlyFor: "WALLPAPER_POD",
    phase: 5,
    note: "Herkese açık bir API doğrulanamadı; CSV/manuel maliyet yönetimi varsayılan.",
    fields: [{ name: "PRINTSEEKERS_API_KEY", label: "API anahtarı", kind: "secret", scope: "shop" }],
  },
  {
    key: "imageWorker",
    name: "Python görsel işleme worker'ı",
    purpose: "Print QC, seam analizi, mockup compositing",
    phase: 3,
    fields: [
      { name: "IMAGE_WORKER_URL", label: "Worker URL", kind: "url", hint: "https:// ile başlamalı." },
      { name: "IMAGE_WORKER_TOKEN", label: "Erişim token'ı", kind: "secret" },
    ],
  },
];

export const ALL_FIELDS: IntegrationField[] = INTEGRATIONS.flatMap((i) => i.fields);
export const FIELD_NAMES = new Set(ALL_FIELDS.map((f) => f.name));

export function getDefinition(key: IntegrationKey): IntegrationDefinition {
  const d = INTEGRATIONS.find((i) => i.key === key);
  if (!d) throw new Error(`Bilinmeyen entegrasyon: ${key}`);
  return d;
}

export function getField(name: string): IntegrationField | undefined {
  return ALL_FIELDS.find((f) => f.name === name);
}

export const fieldScope = (f: Pick<IntegrationField, "scope">): FieldScope => f.scope ?? "account";

/** "secret" ve "url" alanları gizlidir; ekranda yalnızca maske gösterilir. */
export function isSensitive(f: IntegrationField) {
  return f.kind !== "text";
}

/**
 * Bir alan değerinin biçimini doğrular. Hata mesajı döndürür; geçerliyse null.
 * Canlı erişim kontrolü DEĞİLDİR.
 */
export function validateFieldValue(f: IntegrationField, raw: string): string | null {
  const v = raw.trim();
  if (!v) return `${f.label} boş olamaz.`;
  if (v.length > 2000) return `${f.label} çok uzun.`;
  if (/\s/.test(v)) return `${f.label} boşluk içeremez.`;
  if (f.kind === "url") {
    try {
      const u = new URL(v);
      if (u.protocol !== "https:") return `${f.label} https:// ile başlamalı.`;
    } catch {
      return `${f.label} geçerli bir URL değil.`;
    }
  }
  if (f.pattern && !f.pattern.test(v)) return f.patternMessage ?? `${f.label} biçimi geçersiz.`;
  return null;
}

/**
 * Ekranda gösterilecek maske. Gizli değerin yalnızca son 4 karakteri
 * (değer yeterince uzunsa) gösterilir; kısa değerlerde hiçbir karakter gösterilmez.
 */
export function maskValue(f: IntegrationField, value: string): string {
  if (!isSensitive(f)) return value;
  return value.length >= 16 ? `••••${value.slice(-4)}` : "••••••••";
}
