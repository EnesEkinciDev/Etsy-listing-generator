/**
 * Çoklu AI metin sağlayıcı katmanı (saf mantık, ağ çağrısı enjekte edilir).
 *
 * Gemini, Groq, OpenRouter, Mistral ve Cloudflare Workers AI aynı
 * "OpenAI uyumlu" chat/completions biçimini kullanır; tek istemci yeter.
 * Claude (Anthropic) resmi SDK ile çağrılır; çağrı fonksiyonu dışarıdan verilir
 * (bkz. `text.ts`). Sıra: kullanıcının seçtiği sağlayıcı sırası; anahtarı olmayan
 * atlanır, limit/hata alan için bir sonrakine geçilir.
 *
 * Gizlilik: bu katmana yalnızca ürün bilgisi gönderilir. Müşteri, sipariş veya
 * kişisel veri gönderilmez (Gemini ücretsiz katmanı girdileri ürün geliştirmede kullanabilir).
 */
import { DEFAULT_TEXT_MODELS } from "@/lib/integrations/catalog";
import { BRAND } from "@/lib/config/brand";

export const TEXT_PROVIDERS = ["gemini", "groq", "openrouter", "mistral", "cloudflare", "anthropic"] as const;
export type TextProviderId = (typeof TEXT_PROVIDERS)[number];
export const DEFAULT_PROVIDER_ORDER: TextProviderId[] = ["gemini", "groq", "mistral", "openrouter", "cloudflare", "anthropic"];

export interface ProviderSpec {
  id: TextProviderId;
  label: string;
  /** Ücretsiz katmanı var mı (Claude ücretlidir). */
  free: boolean;
  /** Gerekli alanlar (entegrasyon kataloğundaki adlarla). */
  requiredFields: string[];
  modelField: string;
  defaultModel: string;
  kind: "openai" | "anthropic";
  /** Görsel girdi kabul ediyor mu (varsayılan modelle). Görselli istekte görsel desteklemeyen sağlayıcı atlanır. */
  vision?: boolean;
}

export const PROVIDER_SPECS: Record<TextProviderId, ProviderSpec> = {
  gemini: { id: "gemini", label: "Google Gemini", free: true, requiredFields: ["GEMINI_API_KEY"], modelField: "GEMINI_MODEL", defaultModel: DEFAULT_TEXT_MODELS.gemini, kind: "openai", vision: true },
  groq: { id: "groq", label: "Groq", free: true, requiredFields: ["GROQ_API_KEY"], modelField: "GROQ_MODEL", defaultModel: DEFAULT_TEXT_MODELS.groq, kind: "openai" },
  openrouter: { id: "openrouter", label: "OpenRouter", free: true, requiredFields: ["OPENROUTER_API_KEY"], modelField: "OPENROUTER_MODEL", defaultModel: DEFAULT_TEXT_MODELS.openrouter, kind: "openai" },
  mistral: { id: "mistral", label: "Mistral", free: true, requiredFields: ["MISTRAL_API_KEY"], modelField: "MISTRAL_MODEL", defaultModel: DEFAULT_TEXT_MODELS.mistral, kind: "openai" },
  cloudflare: {
    id: "cloudflare",
    label: "Cloudflare Workers AI",
    free: true,
    requiredFields: ["CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN"],
    modelField: "CLOUDFLARE_AI_MODEL",
    defaultModel: DEFAULT_TEXT_MODELS.cloudflare,
    kind: "openai",
  },
  anthropic: { id: "anthropic", label: "Claude", free: false, requiredFields: ["ANTHROPIC_API_KEY"], modelField: "ANTHROPIC_MODEL", defaultModel: DEFAULT_TEXT_MODELS.anthropic, kind: "anthropic", vision: true },
};

/** Sağlayıcı alanlarının tümü (anahtar çözümlemesi için). */
export const PROVIDER_FIELD_NAMES = [...new Set(Object.values(PROVIDER_SPECS).flatMap((s) => [...s.requiredFields, s.modelField]))];

export function parseProviderOrder(raw: string | null | undefined): TextProviderId[] {
  if (!raw?.trim()) return [...DEFAULT_PROVIDER_ORDER];
  const ids = raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s): s is TextProviderId => (TEXT_PROVIDERS as readonly string[]).includes(s));
  const uniq = [...new Set(ids)];
  return uniq.length ? uniq : [...DEFAULT_PROVIDER_ORDER];
}

export interface ResolvedProvider {
  spec: ProviderSpec;
  model: string;
  /** Alan adı → değer (gizli). Asla loglanmaz veya arayüze gönderilmez. */
  values: Record<string, string>;
}

/** Sırayı ve elde olan değerleri birleştirir; anahtarı eksik sağlayıcıları ayırır. */
export function resolveProviders(order: TextProviderId[], values: Record<string, string | null | undefined>): { ready: ResolvedProvider[]; missing: TextProviderId[] } {
  const ready: ResolvedProvider[] = [];
  const missing: TextProviderId[] = [];
  for (const id of order) {
    const spec = PROVIDER_SPECS[id];
    const v: Record<string, string> = {};
    let ok = true;
    for (const f of spec.requiredFields) {
      const x = values[f]?.trim();
      if (x) v[f] = x;
      else ok = false;
    }
    if (!ok) {
      missing.push(id);
      continue;
    }
    ready.push({ spec, model: values[spec.modelField]?.trim() || spec.defaultModel, values: v });
  }
  return { ready, missing };
}

export interface TextRequest {
  system: string;
  user: string;
  maxTokens: number;
  /** Yanıtın tek bir JSON nesnesi olması isteniyor mu. */
  json?: boolean;
  /** Kullanıcı mesajına eklenen görseller (base64, önek yok). Yalnızca `vision` sağlayıcılara gider. */
  images?: TextImage[];
}

export const TEXT_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export interface TextImage {
  mediaType: (typeof TEXT_IMAGE_TYPES)[number];
  /** Base64 gövde (data: öneki olmadan). */
  data: string;
}

export function openAiEndpoint(p: ResolvedProvider): { url: string; headers: Record<string, string> } {
  const v = p.values;
  switch (p.spec.id) {
    case "gemini":
      return { url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", headers: { Authorization: `Bearer ${v.GEMINI_API_KEY}` } };
    case "groq":
      return { url: "https://api.groq.com/openai/v1/chat/completions", headers: { Authorization: `Bearer ${v.GROQ_API_KEY}` } };
    case "openrouter":
      return {
        url: "https://openrouter.ai/api/v1/chat/completions",
        // X-Title: OpenRouter panelinde uygulamayı tanımlamak için (kişisel bilgi değil)
        headers: { Authorization: `Bearer ${v.OPENROUTER_API_KEY}`, "X-Title": BRAND.name },
      };
    case "mistral":
      return { url: "https://api.mistral.ai/v1/chat/completions", headers: { Authorization: `Bearer ${v.MISTRAL_API_KEY}` } };
    case "cloudflare":
      return {
        url: `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(v.CLOUDFLARE_ACCOUNT_ID)}/ai/v1/chat/completions`,
        headers: { Authorization: `Bearer ${v.CLOUDFLARE_API_TOKEN}` },
      };
    default:
      throw new Error(`${p.spec.label} OpenAI uyumlu değil.`);
  }
}

/**
 * Düşünme seviyeli Gemini modelleri (3.x, 4.x; ör. gemini-4-hydrogen, gemini-3.8-flash).
 * Varsayılan düşünme seviyesi (Gemini 4'te `high`) uzun sürer, düşünme token'ları
 * çıktı sınırından yer ve büyük görselli isteklerde 503/zaman aşımına yol açar.
 */
export function isGeminiThinkingModel(p: ResolvedProvider): boolean {
  return p.spec.id === "gemini" && /^(models\/)?gemini-([3-9]|\d{2,})/i.test(p.model);
}

/** İlan metni derin akıl yürütme gerektirmez: düşük seviye hızlıdır ve kotayı korur. */
export const GEMINI_REASONING_EFFORT = "low";
export const GEMINI_THINKING_HEADROOM = 8192;

export function buildOpenAiBody(p: ResolvedProvider, req: TextRequest) {
  const thinking = isGeminiThinkingModel(p);
  const user = req.images?.length
    ? [{ type: "text", text: req.user }, ...req.images.map((im) => ({ type: "image_url", image_url: { url: `data:${im.mediaType};base64,${im.data}` } }))]
    : req.user;
  return {
    model: p.model,
    messages: [
      { role: "system", content: req.system },
      { role: "user", content: user },
    ],
    max_tokens: thinking ? req.maxTokens + GEMINI_THINKING_HEADROOM : req.maxTokens,
    ...(thinking ? { reasoning_effort: GEMINI_REASONING_EFFORT } : {}),
    ...(req.json ? { response_format: { type: "json_object" } } : {}),
  };
}

export class ProviderError extends Error {
  constructor(
    readonly provider: TextProviderId,
    message: string,
    readonly status: number | null = null,
    /** Yalnızca sunucu kaydı için sağlayıcı hata ayrıntısı. */
    readonly detail?: string,
  ) {
    super(message);
  }
}

/** HTTP hata kodunu kısa Türkçe açıklamaya çevirir (anahtar veya yanıt gövdesi içermez). */
export function describeStatus(status: number | null): string {
  if (status === null) return "bağlantı kurulamadı veya zaman aşımı";
  if (status === 401 || status === 403) return "anahtar geçersiz veya yetkisiz";
  if (status === 400) return "istek reddedildi (HTTP 400): anahtar veya model adı geçersiz olabilir";
  if (status === 404) return "model veya uç nokta bulunamadı";
  if (status === 429) return "kota/limit doldu";
  if (status >= 500) return `sağlayıcı geçici hata verdi (HTTP ${status})`;
  return `istek reddedildi (HTTP ${status})`;
}

export function parseOpenAiResponse(json: unknown): string {
  const choices = (json as { choices?: { message?: { content?: unknown } }[] })?.choices;
  const content = choices?.[0]?.message?.content;
  if (typeof content === "string" && content.trim()) return content;
  // Bazı sağlayıcılar içerik parçaları dizisi döndürür
  if (Array.isArray(content)) {
    const text = content.map((c) => (typeof c === "string" ? c : typeof c?.text === "string" ? c.text : "")).join("");
    if (text.trim()) return text;
  }
  throw new Error("Yanıtta metin yok.");
}

/** Model yanıtından ilk JSON nesnesini çıkarır (``` çitlerini ve ön/son metni yok sayar). */
export function extractJsonObject(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Yanıtta JSON nesnesi yok.");
  return JSON.parse(body.slice(start, end + 1));
}

export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  text?(): Promise<string>;
}>;

export type AnthropicCall = (p: ResolvedProvider, req: TextRequest, signal: AbortSignal) => Promise<string>;

export interface ChainDeps {
  fetch: FetchLike;
  anthropic?: AnthropicCall;
  /** Tek deneme için süre sınırı. */
  timeoutMs?: number;
  /** Tüm zincir için toplam süre (sunucu fonksiyonu süre sınırının altında kalmak için). */
  budgetMs?: number;
  now?: () => number;
  /** Yeniden deneme beklemesi (testte anında). */
  sleep?: (ms: number) => Promise<void>;
  /** Sunucu kaydı (gizli değer içermez). */
  log?: (line: string) => void;
}

/** 5xx geçicidir (ör. 503 aşırı yük): aynı model bir kez daha denenir, sonra sağlayıcının varsayılan modeline düşülür. 429 (kota) beklemeden sıradakine geçer. */
const isTransient = (status: number | null) => status !== null && status >= 500;
const RETRY_DELAY_MS = 1500;
/** Tek deneme: görselli tam ilan uzun sürebilir. Toplam bütçe sayfanın maxDuration (300 sn) değerinin altında. */
const DEFAULT_ATTEMPT_MS = 120_000;
const DEFAULT_BUDGET_MS = 270_000;
const MIN_ATTEMPT_MS = 15_000;

export interface ChainAttempt {
  provider: TextProviderId;
  model: string;
  ok: boolean;
  error?: string;
}

export type ChainResult =
  | { ok: true; text: string; provider: TextProviderId; model: string; attempts: ChainAttempt[] }
  | { ok: false; attempts: ChainAttempt[] };

async function callOne(p: ResolvedProvider, req: TextRequest, deps: ChainDeps, signal: AbortSignal): Promise<string> {
  if (p.spec.kind === "anthropic") {
    if (!deps.anthropic) throw new ProviderError(p.spec.id, "Claude istemcisi yok.");
    return deps.anthropic(p, req, signal);
  }
  const { url, headers } = openAiEndpoint(p);
  let res: Awaited<ReturnType<FetchLike>>;
  try {
    res = await deps.fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(buildOpenAiBody(p, req)), signal });
  } catch {
    throw new ProviderError(p.spec.id, describeStatus(null));
  }
  if (!res.ok) {
    // Sağlayıcının hata açıklaması yalnızca sunucu kaydına (kısaltılmış; anahtar içermez)
    const detail = await res.text?.().catch(() => "");
    throw new ProviderError(p.spec.id, describeStatus(res.status), res.status, detail ? detail.replace(/\s+/g, " ").slice(0, 300) : undefined);
  }
  try {
    return parseOpenAiResponse(await res.json());
  } catch (e) {
    throw new ProviderError(p.spec.id, (e as Error).message, res.status);
  }
}

/**
 * Sağlayıcıları sırayla dener. `validate` verilirse yanıt geçersiz sayıldığında
 * (ör. JSON bozuk) da sıradakine geçilir.
 */
export async function runTextChain(providers: ResolvedProvider[], req: TextRequest, deps: ChainDeps, validate?: (text: string) => string | null): Promise<ChainResult> {
  const attempts: ChainAttempt[] = [];
  const now = deps.now ?? Date.now;
  const deadline = now() + (deps.budgetMs ?? DEFAULT_BUDGET_MS);
  for (const p of providers) {
    if (req.images?.length && !p.spec.vision) {
      attempts.push({ provider: p.spec.id, model: p.model, ok: false, error: "görsel girdiyi desteklemiyor" });
      continue;
    }
    // Geçici hatada: aynı model bir kez daha (kısa bekleme), sonra varsayılan modele düş (seçilen model farklıysa)
    const plan: { model: string; wait: boolean }[] = [{ model: p.model, wait: false }];
    for (let i = 0; i < plan.length; i++) {
      const step = plan[i];
      const run: ResolvedProvider = step.model === p.model ? p : { ...p, model: step.model };
      if (step.wait) await (deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))))(RETRY_DELAY_MS);
      const left = deadline - now();
      if (left < MIN_ATTEMPT_MS) {
        attempts.push({ provider: p.spec.id, model: run.model, ok: false, error: "süre doldu, denenmedi" });
        return { ok: false, attempts };
      }
      const signal = AbortSignal.timeout(Math.min(deps.timeoutMs ?? DEFAULT_ATTEMPT_MS, left));
      try {
        const text = await callOne(run, req, deps, signal);
        const problem = validate?.(text) ?? null;
        if (problem) {
          attempts.push({ provider: p.spec.id, model: run.model, ok: false, error: problem });
          break;
        }
        attempts.push({ provider: p.spec.id, model: run.model, ok: true });
        return { ok: true, text, provider: p.spec.id, model: run.model, attempts };
      } catch (e) {
        const msg = e instanceof ProviderError ? e.message : "beklenmeyen hata";
        const status = e instanceof ProviderError ? e.status : null;
        attempts.push({ provider: p.spec.id, model: run.model, ok: false, error: msg });
        const detail = e instanceof ProviderError && e.detail ? ` | ${e.detail}` : "";
        deps.log?.(`[ai] ${p.spec.id} ${run.model} başarısız: ${msg}${detail}`);
        if (p.spec.kind === "openai" && isTransient(status) && plan.length === 1) {
          plan.push({ model: p.model, wait: true });
          if (p.spec.defaultModel !== p.model) plan.push({ model: p.spec.defaultModel, wait: false });
        }
      }
    }
  }
  return { ok: false, attempts };
}
