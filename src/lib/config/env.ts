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
  // Panelden girilen entegrasyon anahtarlarını şifreler (yoksa AUTH_SECRET kullanılır)
  SECRETS_ENCRYPTION_KEY: z.string().min(32).optional(),
  // Supabase
  NEXT_PUBLIC_SUPABASE_URL: z.url().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  SUPABASE_WORKSPACE_ID: z.uuid().optional(),
  // Yerel veri
  DATA_DIR: z.string().default(".data"),
  // AI sağlayıcıları
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_MODEL: z.string().optional(),
  AI_TEXT_PROVIDER_ORDER: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().optional(),
  GROQ_API_KEY: z.string().optional(),
  GROQ_MODEL: z.string().optional(),
  OPENROUTER_API_KEY: z.string().optional(),
  OPENROUTER_MODEL: z.string().optional(),
  MISTRAL_API_KEY: z.string().optional(),
  MISTRAL_MODEL: z.string().optional(),
  CLOUDFLARE_ACCOUNT_ID: z.string().optional(),
  CLOUDFLARE_API_TOKEN: z.string().optional(),
  CLOUDFLARE_AI_MODEL: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  IMAGE_PROVIDER: z.string().optional(),
  IMAGE_PROVIDER_API_KEY: z.string().optional(),
  // Pazar yeri / pazarlama
  ETSY_API_KEY: z.string().optional(),
  ETSY_SHARED_SECRET: z.string().optional(),
  ETSY_SHOP_ID: z.string().optional(),
  SHOPIFY_STORE_DOMAIN: z.string().optional(),
  SHOPIFY_CLIENT_ID: z.string().optional(),
  SHOPIFY_CLIENT_SECRET: z.string().optional(),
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

/** Yalnızca ortam değişkeniyle yapılandırılan altyapı (panelden girilemez). */
export function supabaseStatus() {
  const e = env();
  const missing = (["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"] as const).filter((k) => !e[k]);
  return { configured: missing.length === 0, missing: [...missing] as string[], serviceRole: Boolean(e.SUPABASE_SERVICE_ROLE_KEY) };
}
