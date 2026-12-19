import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { getIntegrationValue } from "@/lib/integrations";
import {
  PROVIDER_FIELD_NAMES,
  PROVIDER_SPECS,
  ProviderError,
  describeStatus,
  parseProviderOrder,
  resolveProviders,
  runTextChain,
  type AnthropicCall,
  type ChainResult,
  type FetchLike,
  type TextProviderId,
  type TextRequest,
} from "./providers";

/**
 * Sunucu tarafı metin üretimi: panelden/ortamdan anahtarları çözer ve
 * sağlayıcı zincirini çalıştırır. Anahtarlar yalnızca bu modülde okunur.
 */

/** Sunucu tarafında server-side fallback'i destekleyen Claude modelleri. */
const FALLBACK_MODELS = new Set(["claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5"]);

const callAnthropic: AnthropicCall = async (p, req, signal) => {
  const client = new Anthropic({ apiKey: p.values.ANTHROPIC_API_KEY, maxRetries: 1 });
  try {
    const params = {
      model: p.model,
      max_tokens: req.maxTokens,
      system: req.system,
      messages: [
        {
          role: "user" as const,
          content: req.images?.length
            ? [
                ...req.images.map((im) => ({ type: "image" as const, source: { type: "base64" as const, media_type: im.mediaType, data: im.data } })),
                { type: "text" as const, text: req.user },
              ]
            : req.user,
        },
      ],
    };
    const res = FALLBACK_MODELS.has(p.model)
      ? await client.beta.messages.create({ ...params, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }, { signal })
      : await client.messages.create(params, { signal });
    if (res.stop_reason === "refusal") throw new ProviderError("anthropic", "model isteği reddetti");
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    if (!text.trim()) throw new ProviderError("anthropic", "yanıtta metin yok");
    return text;
  } catch (e) {
    if (e instanceof ProviderError) throw e;
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new ProviderError("anthropic", describeStatus(401), 401);
    if (e instanceof Anthropic.NotFoundError) throw new ProviderError("anthropic", describeStatus(404), 404);
    if (e instanceof Anthropic.RateLimitError) throw new ProviderError("anthropic", describeStatus(429), 429);
    if (e instanceof Anthropic.APIError) throw new ProviderError("anthropic", describeStatus(e.status ?? null), e.status ?? null);
    throw new ProviderError("anthropic", describeStatus(null));
  }
};

async function loadValues(): Promise<Record<string, string | null>> {
  const names = ["AI_TEXT_PROVIDER_ORDER", ...PROVIDER_FIELD_NAMES];
  const vals = await Promise.all(names.map((n) => getIntegrationValue(n)));
  return Object.fromEntries(names.map((n, i) => [n, vals[i]]));
}

export interface TextProviderStatus {
  id: TextProviderId;
  label: string;
  free: boolean;
  configured: boolean;
  model: string;
  /** Görsel girdi kabul ediyor mu (görselden ilan için). */
  vision: boolean;
}

/** Arayüz için: sıradaki sağlayıcılar ve anahtar durumu (değer içermez). */
export async function getTextProviderStatuses(): Promise<TextProviderStatus[]> {
  const values = await loadValues();
  const order = parseProviderOrder(values.AI_TEXT_PROVIDER_ORDER);
  const { ready } = resolveProviders(order, values);
  return order.map((id) => {
    const r = ready.find((x) => x.spec.id === id);
    return { id, label: PROVIDER_SPECS[id].label, free: PROVIDER_SPECS[id].free, vision: Boolean(PROVIDER_SPECS[id].vision), configured: Boolean(r), model: r?.model ?? values[PROVIDER_SPECS[id].modelField] ?? PROVIDER_SPECS[id].defaultModel };
  });
}

export type GenerateTextResult = ChainResult | { ok: false; attempts: []; noProvider: true };

export async function generateText(req: TextRequest, validate?: (text: string) => string | null): Promise<GenerateTextResult> {
  const values = await loadValues();
  const { ready } = resolveProviders(parseProviderOrder(values.AI_TEXT_PROVIDER_ORDER), values);
  if (!ready.length) return { ok: false, attempts: [], noProvider: true };
  return runTextChain(ready, req, { fetch: fetch as unknown as FetchLike, anthropic: callAnthropic, log: (line) => console.warn(line) }, validate);
}
