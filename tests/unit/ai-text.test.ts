import { DEFAULT_TEXT_MODELS } from "@/lib/integrations/catalog";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_PROVIDER_ORDER,
  buildOpenAiBody,
  GEMINI_REASONING_EFFORT,
  GEMINI_THINKING_HEADROOM,
  extractJsonObject,
  openAiEndpoint,
  parseProviderOrder,
  resolveProviders,
  runTextChain,
  type FetchLike,
} from "@/lib/ai/providers";
import { buildListingPrompt, mergeAiListing, parseAiListing } from "@/lib/domain/listing-ai";
import { approvedClaims, generateListing, validateListing, type ListingInput } from "@/lib/domain/listing-engine";
import type { Material, ProductSize } from "@/lib/domain/types";
import { getField, validateFieldValue } from "@/lib/integrations/catalog";

const mat = (over: Partial<Material> = {}): Material => ({
  id: "m1",
  name: "Peel & Stick Matte",
  supplierMaterialId: null,
  description: "Removable matte finish.",
  verification: "VERIFIED",
  claims: [{ claim: "removable", documentRef: "spec.pdf", verified: true }],
  active: true,
  ...over,
});
const size: ProductSize = { id: "s1", kind: "PANEL", label: "Panel", widthIn: 24, heightIn: 108, verification: "VERIFIED", source: "Printseekers", active: true };
const input = (over: Partial<ListingInput> = {}): ListingInput => ({
  productId: "p1",
  sku: "VF-0001",
  name: "Moody Peony",
  productType: "SEAMLESS_WALLPAPER",
  repeatType: "HALF_DROP",
  repeatWidthIn: 24,
  repeatHeightIn: 24,
  primaryKeyword: "dark floral wallpaper",
  secondaryKeywords: ["moody botanical"],
  targetRoom: "bedroom",
  designStyle: "vintage",
  motifs: ["peony", "fern"],
  paletteNames: ["charcoal", "blush"],
  background: "dark",
  physicalScale: "medium",
  differentiationPoints: [],
  materials: [mat()],
  sizes: [size],
  processingTimeDays: 5,
  competitorNames: ["RivalShopCo"],
  researchKeywords: ["peony wall decor"],
  hasSampleVariant: false,
  ...over,
});
const ctxFor = (i: ListingInput) => ({
  productType: i.productType,
  approvedClaims: approvedClaims(i.materials),
  competitorNames: i.competitorNames,
  verifiedMaterialCount: 1,
  verifiedSizeCount: 1,
});

const KEYS = { GEMINI_API_KEY: "g-key", GROQ_API_KEY: "gsk_x", MISTRAL_API_KEY: "m", CLOUDFLARE_ACCOUNT_ID: "a".repeat(32), CLOUDFLARE_API_TOKEN: "cf" };

describe("sağlayıcı sırası ve çözümleme", () => {
  it("boş veya geçersiz sıra varsayılana döner; tekrarları atar", () => {
    expect(parseProviderOrder(null)).toEqual(DEFAULT_PROVIDER_ORDER);
    expect(parseProviderOrder("foo, bar")).toEqual(DEFAULT_PROVIDER_ORDER);
    expect(parseProviderOrder("groq,gemini,groq")).toEqual(["groq", "gemini"]);
  });
  it("anahtarı olmayanları atlar, model boşsa varsayılanı kullanır", () => {
    const { ready, missing } = resolveProviders(["gemini", "openrouter", "cloudflare", "anthropic"], { ...KEYS, GEMINI_MODEL: "gemini-x" });
    expect(ready.map((r) => r.spec.id)).toEqual(["gemini", "cloudflare"]);
    expect(ready[0].model).toBe("gemini-x");
    expect(ready[1].model).toBe("@cf/openai/gpt-oss-120b");
    expect(missing).toEqual(["openrouter", "anthropic"]);
  });
  it("OpenAI uyumlu uç noktaları ve gövdeyi kurar", () => {
    const { ready } = resolveProviders(["gemini", "cloudflare"], KEYS);
    expect(openAiEndpoint(ready[0]).url).toBe("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
    expect(openAiEndpoint(ready[0]).headers.Authorization).toBe("Bearer g-key");
    expect(openAiEndpoint(ready[1]).url).toContain(`/accounts/${"a".repeat(32)}/ai/v1/chat/completions`);
    const body = buildOpenAiBody(ready[0], { system: "s", user: "u", maxTokens: 100, json: true });
    expect(body.messages.map((m) => m.role)).toEqual(["system", "user"]);
    expect(body.response_format).toEqual({ type: "json_object" });
  });
  it("sağlayıcı sırası alanı biçimi doğrular", () => {
    const f = getField("AI_TEXT_PROVIDER_ORDER")!;
    expect(validateFieldValue(f, "gemini,groq")).toBeNull();
    expect(validateFieldValue(f, "gemini,openai")).toMatch(/Yalnızca/);
  });
});

describe("zincir (runTextChain)", () => {
  const ok = (content: string) => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) });
  const fail = (status: number) => ({ ok: false, status, json: async () => ({ error: "x" }) });

  it("limit dolan sağlayıcıdan sonrakine geçer ve hatayı anahtar sızdırmadan kaydeder", async () => {
    const { ready } = resolveProviders(["gemini", "groq"], KEYS);
    const calls: string[] = [];
    const fetch: FetchLike = async (url) => {
      calls.push(url);
      return url.includes("googleapis") ? fail(429) : ok("merhaba");
    };
    const r = await runTextChain(ready, { system: "s", user: "u", maxTokens: 10 }, { fetch });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.provider).toBe("groq");
    expect(calls).toHaveLength(2);
    expect(r.attempts[0]).toMatchObject({ provider: "gemini", ok: false, error: "kota/limit doldu" });
    expect(JSON.stringify(r.attempts)).not.toContain("g-key");
  });
  it("5xx'te aynı modeli bir kez yeniden dener, olmazsa sağlayıcının varsayılan modeline düşer", async () => {
    const { ready } = resolveProviders(["gemini", "groq"], { ...KEYS, GEMINI_MODEL: "gemini-4-hydrogen" });
    const models: string[] = [];
    const fetch: FetchLike = async (url, init) => {
      if (!url.includes("googleapis")) return ok("groq");
      const model = JSON.parse(String(init.body)).model as string;
      models.push(model);
      return model === "gemini-4-hydrogen" ? fail(503) : ok(`gemini:${model}`);
    };
    const logs: string[] = [];
    const r = await runTextChain(ready, { system: "s", user: "u", maxTokens: 10 }, { fetch, sleep: async () => {}, log: (l) => logs.push(l) });
    expect(models).toEqual(["gemini-4-hydrogen", "gemini-4-hydrogen", DEFAULT_TEXT_MODELS.gemini]);
    expect(r.ok && r.provider).toBe("gemini");
    expect(r.ok && r.model).toBe(DEFAULT_TEXT_MODELS.gemini);
    expect(r.attempts[0].error).toBe("sağlayıcı geçici hata verdi (HTTP 503)");
    expect(logs.join("\n")).not.toContain("g-key");
  });
  it("düşünen Gemini modellerinde düşük düşünme seviyesi ve ek token payı gönderir", () => {
    const hydro = resolveProviders(["gemini"], { ...KEYS, GEMINI_MODEL: "gemini-4-hydrogen" }).ready[0];
    const body = buildOpenAiBody(hydro, { system: "s", user: "u", maxTokens: 100 }) as Record<string, unknown>;
    expect(body.reasoning_effort).toBe(GEMINI_REASONING_EFFORT);
    expect(body.max_tokens).toBe(100 + GEMINI_THINKING_HEADROOM);
    const old = resolveProviders(["gemini"], { ...KEYS, GEMINI_MODEL: "gemini-2.5-flash" }).ready[0];
    expect((buildOpenAiBody(old, { system: "s", user: "u", maxTokens: 100 }) as Record<string, unknown>).reasoning_effort).toBeUndefined();
    const groq = resolveProviders(["groq"], KEYS).ready[0];
    expect((buildOpenAiBody(groq, { system: "s", user: "u", maxTokens: 100 }) as Record<string, unknown>).max_tokens).toBe(100);
  });
  it("sağlayıcı hata ayrıntısını yalnızca sunucu kaydına yazar; toplam süre dolunca yeni deneme başlatmaz", async () => {
    const { ready } = resolveProviders(["gemini"], { ...KEYS, GEMINI_MODEL: "gemini-4-hydrogen" });
    let t = 0;
    let calls = 0;
    const fetch: FetchLike = async () => {
      calls++;
      t += 100_000;
      return { ok: false, status: 503, json: async () => ({}), text: async () => '{"error":{"message":"The model is overloaded."}}' };
    };
    const logs: string[] = [];
    const r = await runTextChain(ready, { system: "s", user: "u", maxTokens: 10 }, { fetch, sleep: async () => {}, log: (l) => logs.push(l), now: () => t, budgetMs: 150_000 });
    expect(r.ok).toBe(false);
    expect(calls).toBe(2);
    expect(r.attempts.at(-1)?.error).toBe("süre doldu, denenmedi");
    expect(logs[0]).toContain("The model is overloaded.");
    expect(JSON.stringify(r.attempts)).not.toContain("overloaded");
  });
  it("doğrulayıcı reddederse sıradakine geçer; hepsi başarısızsa ok=false", async () => {
    const { ready } = resolveProviders(["gemini", "groq"], KEYS);
    const fetch: FetchLike = async () => ok("bozuk");
    const r = await runTextChain(ready, { system: "s", user: "u", maxTokens: 10 }, { fetch }, () => "JSON yok");
    expect(r.ok).toBe(false);
    expect(r.attempts.map((a) => a.error)).toEqual(["JSON yok", "JSON yok"]);
  });
  it("ağ hatasını yakalar; Claude için enjekte edilen çağrıyı kullanır", async () => {
    const { ready } = resolveProviders(["groq", "anthropic"], { ...KEYS, ANTHROPIC_API_KEY: "sk-ant-x" });
    const fetch: FetchLike = async () => {
      throw new Error("ECONNRESET");
    };
    const r = await runTextChain(ready, { system: "s", user: "u", maxTokens: 10 }, { fetch, anthropic: async (p) => `claude:${p.model}` });
    expect(r.ok && r.text).toBe("claude:claude-opus-5-5");
    expect(r.attempts[0].error).toMatch(/bağlantı/);
  });
  it("JSON'u kod çiti ve ön metinden ayıklar", () => {
    expect(extractJsonObject('Sure!\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJsonObject('x {"b":[1,2]} y')).toEqual({ b: [1, 2] });
    expect(() => extractJsonObject("no json")).toThrow();
  });
});

describe("AI ilan katmanı", () => {
  it("prompt yalnızca doğrulanmış malzemeyi içerir ve yasak iddiaları listeler", () => {
    const i = input({ materials: [mat(), mat({ id: "m2", name: "Grasscloth", verification: "UNVERIFIED" })] });
    const p = buildListingPrompt(i, generateListing(i), approvedClaims(i.materials));
    expect(p.user).toContain("Peel & Stick Matte");
    expect(p.user).not.toContain("Grasscloth");
    expect(p.system).toMatch(/Never use the word mural/);
    expect(p.system).toMatch(/waterproof/);
  });
  it("tag'leri temizler, eksikleri kural motorundan tamamlar ve doğrulamadan geçer", () => {
    const i = input();
    const draft = generateListing(i);
    const ai = parseAiListing(
      {
        title: "Dark Floral Wallpaper, Vintage Peony and Fern Design for a Moody Bedroom",
        tags: ["Dark Floral Decor", "moody peony accent wall decor", "rivalshopco peony", "peony wallpaper", "peony wallpaper", "fern print"],
        intro: "Moody Peony wraps your bedroom in deep charcoal blooms with soft blush petals and trailing ferns. It brings a vintage, cozy feeling to any accent wall.",
      },
      i,
      draft,
    );
    expect(ai.tags).toHaveLength(13);
    expect(ai.tags.slice(0, 3)).toEqual(["dark floral decor", "peony wallpaper", "fern print"]);
    expect(ai.tags.every((t) => [...t].length <= 20)).toBe(true);
    expect(ai.notes.join(" ")).toMatch(/çıkarıldı/);
    const merged = mergeAiListing(draft, ai, i);
    expect(merged.description.startsWith("Moody Peony wraps")).toBe(true);
    expect(merged.description).toContain("repeats seamlessly");
    expect(merged.description).toContain("SIZE GUIDE");
    const report = validateListing({ title: merged.title, tags: merged.tags, description: merged.description, altTexts: [], primaryKeyword: merged.primaryKeyword }, ctxFor(i));
    expect(report.valid).toBe(true);
  });
  it("140 karakteri aşan başlıkta kural başlığına döner; uydurma iddia doğrulamada yakalanır", () => {
    const i = input();
    const draft = generateListing(i);
    const ai = parseAiListing({ title: "Waterproof ".repeat(20), tags: draft.tags, intro: "A waterproof and eco-friendly wallpaper that you will love in any room of the house." }, i, draft);
    expect(ai.title).toBe(draft.title);
    const merged = mergeAiListing(draft, ai, i);
    const report = validateListing({ title: merged.title, tags: merged.tags, description: merged.description, altTexts: [], primaryKeyword: merged.primaryKeyword }, ctxFor(i));
    expect(report.valid).toBe(false);
    expect(report.issues.filter((x) => x.field === "claims").map((x) => x.message).join(" ")).toMatch(/waterproof/);
  });
  it("bozuk yanıtı reddeder", () => {
    const i = input();
    expect(() => parseAiListing({ title: "x" }, i, generateListing(i))).toThrow(/biçim/);
  });
});
