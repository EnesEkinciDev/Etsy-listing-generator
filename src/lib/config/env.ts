import "server-only";
import { z } from "zod";

/**
 * Sunucu ortam değişkenleri. Bu modül yalnızca sunucuda çalışır ("server-only");
 * gizli anahtarlar istemci paketine asla girmez. Entegrasyon durumu ekranı
 * değerleri değil, yalnızca "yapılandırıldı / yapılandırılmadı" bilgisini görür.
 */
const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  // Kimlik doğrulama — yerel mod
  AUTH_SECRET: z.string().min(32).optional(),
  LOCAL_ADMIN_PASSWORD: z.string().min(12).optional(),
  // Supabase
  NEXT_PUBLIC_SUPABASE_URL: z.url().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  SUPABASE_WORKSPACE_ID: z.uuid().optional(),
  // Yerel veri
  DATA_DIR: z.string().default(".data"),
  // AI sağlayıcıları
  ANTHROPIC_API_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  IMAGE_PROVIDER: z.string().optional(),
  IMAGE_PROVIDER_API_KEY: z.string().optional(),
  // Pazar yeri / pazarlama
  ETSY_API_KEY: z.string().optional(),
  ETSY_SHARED_SECRET: z.string().optional(),
  ETSY_SHOP_ID: z.string().optional(),
  PINTEREST_APP_ID: z.string().optional(),
  PINTEREST_APP_SECRET: z.string().optional(),
  MAKE_WEBHOOK_URL: z.url().optional(),
  PRINTSEEKERS_API_KEY: z.string().optional(),
  // Python görsel işleme worker'ı
  IMAGE_WORKER_URL: z.url().optional(),
  IMAGE_WORKER_TOKEN: z.string().optional(),
});

export type ServerEnv = z.infer<typeof schema>;

let cached: ServerEnv | null = null;

export function env(): ServerEnv {
  if (cached) return cached;
  // Boş string'leri "tanımsız" kabul et (.env.example'dan kopyalanan boş satırlar).
  const raw = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== undefined && v !== ""));
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Ortam değişkenleri geçersiz: ${issues}`);
  }
  cached = parsed.data;
  return cached;
}

export function isSupabaseConfigured() {
  const e = env();
  return Boolean(e.NEXT_PUBLIC_SUPABASE_URL && e.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export type BackendMode = "supabase" | "local";
export function backendMode(): BackendMode {
  return isSupabaseConfigured() ? "supabase" : "local";
}

export type IntegrationKey =
  | "supabase"
  | "anthropic"
  | "openai"
  | "imageProvider"
  | "etsy"
  | "pinterest"
  | "make"
  | "printseekers"
  | "imageWorker";

export interface IntegrationStatus {
  key: IntegrationKey;
  name: string;
  configured: boolean;
  /** Eksik ortam değişkenlerinin ADLARI (değerleri asla). */
  missing: string[];
  purpose: string;
  phase: number;
  /** Canlı erişim doğrulandı mı? Faz 1'de hiçbir entegrasyon canlı test edilmez. */
  liveVerified: false;
  note?: string;
}

export function integrationStatuses(): IntegrationStatus[] {
  const e = env();
  const need = (keys: (keyof ServerEnv)[]) => keys.filter((k) => !e[k]) as string[];
  const row = (
    key: IntegrationKey,
    name: string,
    keys: (keyof ServerEnv)[],
    purpose: string,
    phase: number,
    note?: string,
  ): IntegrationStatus => {
    const missing = need(keys);
    return { key, name, configured: missing.length === 0, missing, purpose, phase, liveVerified: false, note };
  };
  return [
    row("supabase", "Supabase (DB, Auth, Storage)", ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"], "Kalıcı veritabanı, kimlik doğrulama ve dosya depolama", 1, "Yapılandırılmadığında uygulama yerel JSON modunda çalışır."),
    row("anthropic", "Claude API", ["ANTHROPIC_API_KEY"], "Brief, listing, analiz agent'ları", 2),
    row("openai", "OpenAI API (opsiyonel)", ["OPENAI_API_KEY"], "Alternatif metin/görsel sağlayıcı", 3),
    row("imageProvider", "Görsel üretim sağlayıcısı", ["IMAGE_PROVIDER", "IMAGE_PROVIDER_API_KEY"], "Desen ve boş oda üretimi", 3),
    row("etsy", "Etsy Open API v3", ["ETSY_API_KEY", "ETSY_SHARED_SECRET", "ETSY_SHOP_ID"], "Mağaza verisi, draft listing (OAuth gerekir)", 2, "Yayınlama her zaman kullanıcı onayı ister."),
    row("pinterest", "Pinterest API", ["PINTEREST_APP_ID", "PINTEREST_APP_SECRET"], "Trend ve pin yayınlama", 6),
    row("make", "Make.com", ["MAKE_WEBHOOK_URL"], "Otomasyon webhook'ları", 6),
    row("printseekers", "Printseekers", ["PRINTSEEKERS_API_KEY"], "Üretim maliyet kataloğu", 5, "Herkese açık bir API doğrulanamadı; CSV/manuel maliyet yönetimi varsayılan."),
    row("imageWorker", "Python görsel işleme worker'ı", ["IMAGE_WORKER_URL", "IMAGE_WORKER_TOKEN"], "Print QC, seam analizi, mockup compositing", 3),
  ];
}
