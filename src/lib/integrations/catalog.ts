/**
 * Panelden girilebilen entegrasyon alanlarının kataloğu.
 * Bu dosya DEĞER içermez; yalnızca alan adları, etiketler ve doğrulama
 * kuralları vardır. Bu yüzden istemci bileşenleri de içe aktarabilir.
 */

export const INTEGRATION_KEYS = [
  "aiText",
  "gemini",
  "groq",
  "openrouter",
  "mistral",
  "cloudflareAi",
  "anthropic",
  "etsy",
  "shopify",
  "openai",
  "imageProvider",
  "pinterest",
  "make",
  "printseekers",
  "imageWorker",
] as const;
export type IntegrationKey = (typeof INTEGRATION_KEYS)[number];

/** Yalnızca Shopify'ın kendi alan adı: anahtar başka bir sunucuya gönderilemez. */
export const SHOPIFY_DOMAIN_RE = /^[a-z0-9][a-z0-9-]{0,60}\.myshopify\.com$/;

/** Metin sağlayıcılarının varsayılan modelleri (2026-12-05 itibarıyla ücretsiz katmanda olanlar). */
export const DEFAULT_TEXT_MODELS = {
  gemini: "gemini-3.8-flash",
  groq: "openai/gpt-oss-120b",
  openrouter: "openrouter/free",
  mistral: "mistral-small-latest",
  cloudflare: "@cf/openai/gpt-oss-120b",
  anthropic: "claude-opus-5-5",
} as const;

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
  /** İsteğe bağlı alan: boş kalması entegrasyonu "eksik" yapmaz (ör. model adı). */
  optional?: boolean;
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
    key: "aiText",
    name: "AI metin sağlayıcı sırası",
    purpose: "İlan metni için hangi modelin önce deneneceği",
    phase: 5,
    note: "Virgülle ayrılmış sağlayıcı sırası. Anahtarı girilmiş ilk sağlayıcı kullanılır; limit veya hata olursa sıradakine geçilir. Boş bırakılırsa: gemini,groq,mistral,openrouter,cloudflare,anthropic. Sağlayıcılara yalnızca ürün bilgisi gider; müşteri veya sipariş verisi gönderilmez.",
    fields: [
      {
        name: "AI_TEXT_PROVIDER_ORDER",
        label: "Sağlayıcı sırası",
        kind: "text",
        optional: true,
        hint: "Örn. gemini,groq,mistral,openrouter,cloudflare,anthropic",
        pattern: /^(gemini|groq|openrouter|mistral|cloudflare|anthropic)(,(gemini|groq|openrouter|mistral|cloudflare|anthropic))*$/,
        patternMessage: "Yalnızca gemini, groq, openrouter, mistral, cloudflare, anthropic; virgülle ve boşluksuz.",
      },
    ],
  },
  {
    key: "gemini",
    name: "Google Gemini (ücretsiz katman)",
    purpose: "İlan metni: önerilen ana sağlayıcı",
    phase: 5,
    note: "aistudio.google.com → Get API key → Create API key. Projede faturalandırma açılmadıkça ücretsiz katmanda kalır. Ücretsiz katmanda Google gönderilen metni ürün geliştirmek için kullanabilir ve insan inceleyiciler okuyabilir; bu yüzden yalnızca ürün bilgisi gönderilir.",
    fields: [
      { name: "GEMINI_API_KEY", label: "API anahtarı", kind: "secret", hint: "Google AI Studio → API keys." },
      { name: "GEMINI_MODEL", label: "Model", kind: "text", optional: true, hint: `Boş bırakılırsa ${DEFAULT_TEXT_MODELS.gemini}. Gizli değildir.`, pattern: /^[A-Za-z0-9._:\/@-]{2,100}$/, patternMessage: "Model adı geçersiz." },
    ],
  },
  {
    key: "groq",
    name: "Groq (ücretsiz katman)",
    purpose: "İlan metni: hızlı yedek sağlayıcı",
    phase: 5,
    note: "console.groq.com → API Keys. 14 Aralık 2026'dan itibaren ücretsiz modeller günde 100 istekle sınırlı.",
    fields: [
      { name: "GROQ_API_KEY", label: "API anahtarı", kind: "secret", hint: "Genellikle “gsk_” ile başlar." },
      { name: "GROQ_MODEL", label: "Model", kind: "text", optional: true, hint: `Boş bırakılırsa ${DEFAULT_TEXT_MODELS.groq}. Gizli değildir.`, pattern: /^[A-Za-z0-9._:\/@-]{2,100}$/, patternMessage: "Model adı geçersiz." },
    ],
  },
  {
    key: "openrouter",
    name: "OpenRouter (ücretsiz modeller)",
    purpose: "İlan metni: tek anahtarla çok model",
    phase: 5,
    note: "openrouter.ai → Keys. “:free” modeller dakikada 20, günde 50 istek (bir kez 10$ kredi alınırsa günde 1.000).",
    fields: [
      { name: "OPENROUTER_API_KEY", label: "API anahtarı", kind: "secret", hint: "Genellikle “sk-or-” ile başlar." },
      { name: "OPENROUTER_MODEL", label: "Model", kind: "text", optional: true, hint: `Boş bırakılırsa ${DEFAULT_TEXT_MODELS.openrouter}. Gizli değildir.`, pattern: /^[A-Za-z0-9._:\/@-]{2,100}$/, patternMessage: "Model adı geçersiz." },
    ],
  },
  {
    key: "mistral",
    name: "Mistral (ücretsiz Experiment planı)",
    purpose: "İlan metni: yedek sağlayıcı",
    phase: 5,
    note: "console.mistral.ai → API Keys (Experiment planı ücretsizdir).",
    fields: [
      { name: "MISTRAL_API_KEY", label: "API anahtarı", kind: "secret" },
      { name: "MISTRAL_MODEL", label: "Model", kind: "text", optional: true, hint: `Boş bırakılırsa ${DEFAULT_TEXT_MODELS.mistral}. Gizli değildir.`, pattern: /^[A-Za-z0-9._:\/@-]{2,100}$/, patternMessage: "Model adı geçersiz." },
    ],
  },
  {
    key: "cloudflareAi",
    name: "Cloudflare Workers AI (ücretsiz kota)",
    purpose: "İlan metni: son yedek",
    phase: 5,
    note: "Ücretsiz planda günde 10.000 neuron. Token “Workers AI” iznine sahip olmalı.",
    fields: [
      { name: "CLOUDFLARE_ACCOUNT_ID", label: "Account ID", kind: "text", hint: "Cloudflare paneli → sağ kenardaki Account ID.", pattern: /^[a-f0-9]{32}$/, patternMessage: "Account ID 32 karakterlik küçük harfli hex olmalı." },
      { name: "CLOUDFLARE_API_TOKEN", label: "API token", kind: "secret" },
      { name: "CLOUDFLARE_AI_MODEL", label: "Model", kind: "text", optional: true, hint: `Boş bırakılırsa ${DEFAULT_TEXT_MODELS.cloudflare}. Gizli değildir.`, pattern: /^[A-Za-z0-9._:\/@-]{2,100}$/, patternMessage: "Model adı geçersiz." },
    ],
  },
  {
    key: "anthropic",
    name: "Claude API",
    purpose: "Ücretli · ilan metni (en yüksek kalite), brief ve analiz agent'ları",
    phase: 2,
    note: "Ücretlidir: yalnızca anahtar girilirse ve sağlayıcı sırasında yer alırsa kullanılır.",
    fields: [
      {
        name: "ANTHROPIC_API_KEY",
        label: "API anahtarı",
        kind: "secret",
        hint: "console.anthropic.com → API Keys. Genellikle “sk-ant-” ile başlar.",
        pattern: /^sk-ant-[A-Za-z0-9_-]{10,}$/,
        patternMessage: "Claude API anahtarı “sk-ant-” ile başlamalı.",
      },
      { name: "ANTHROPIC_MODEL", label: "Model", kind: "text", optional: true, hint: `Boş bırakılırsa ${DEFAULT_TEXT_MODELS.anthropic}. Gizli değildir.`, pattern: /^[A-Za-z0-9._:\/@-]{2,100}$/, patternMessage: "Model adı geçersiz." },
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
    key: "shopify",
    name: "Shopify",
    purpose: "Ürünleri Shopify mağazanıza taslak olarak gönderme",
    phase: 5,
    note: "Shopify Dev Dashboard'da (dev.shopify.com) mağazanızla aynı hesapta bir uygulama oluşturun, read_products ve write_products izinlerini verin, mağazaya kurun; Client ID ve Client secret uygulamanın Settings sayfasındadır. Anahtar girilmeden de ürünleri CSV olarak indirebilirsiniz. Ürün her zaman taslak gider, yayını siz açarsınız.",
    fields: [
      {
        name: "SHOPIFY_STORE_DOMAIN",
        label: "Mağaza adresi",
        kind: "text",
        hint: "magaza.myshopify.com biçiminde (kendi alan adınız değil). Gizli değildir.",
        scope: "shop",
        pattern: SHOPIFY_DOMAIN_RE,
        patternMessage: "Mağaza adresi magaza.myshopify.com biçiminde olmalı.",
      },
      { name: "SHOPIFY_CLIENT_ID", label: "Client ID", kind: "text", hint: "Gizli değildir.", scope: "shop", pattern: /^[A-Za-z0-9_-]{8,100}$/, patternMessage: "Client ID biçimi geçersiz." },
      { name: "SHOPIFY_CLIENT_SECRET", label: "Client secret", kind: "secret", scope: "shop" },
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
