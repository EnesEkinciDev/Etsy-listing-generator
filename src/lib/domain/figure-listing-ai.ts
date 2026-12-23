/**
 * 3D figür ilanı için AI katmanı (saf mantık; ağ çağrısı yapmaz).
 *
 * Akış duvar kâğıdıyla aynıdır: şablon taslağı (buildFigureListingDraft) → prompt →
 * herhangi bir sağlayıcı → yanıt ayrıştırılır ve Etsy kurallarına göre temizlenir.
 * AI yalnızca başlığı, 13 etiketi ve açıklamanın giriş paragrafını yazar. Ürün
 * detayları, boylar, malzemeler, montaj, üretim ve bakım bölümleri şablondan
 * (kayıtlı verilerden) aynen gelir; model ölçü veya malzeme uyduramaz.
 */
import { z } from "zod";
import { composeSystemPrompt, DEFAULT_LISTING_INSTRUCTIONS } from "./ai-prompts";
import { DEFAULT_ETSY_LIMITS, normalizeTag, validateTitle } from "./etsy-validation";
import { FIGURE_KIND_EN, figureKindOf, FINISH_LABELS_EN, type FigureListingDraft, type ListingContext } from "./figures";
import { checkPlaybookTitle } from "./figure-playbook";
import { findUnverifiedClaims, RESTRICTED_CLAIMS } from "./readiness";

/** Seri/marka adı yalnızca lisanslıysa kullanılabilir (Etsy marka kuralı). */
export function figureBrandAllowed(ctx: Pick<ListingContext, "spec">): boolean {
  return ctx.spec.ipCategory === "LICENSED_IP" && Boolean(ctx.spec.franchise?.trim());
}

/** 3D figür ilanı için kilitli kurallar (Yönetim'den düzenlenemez). */
export function figureLockedRules(franchise: string | null, brandAllowed: boolean): string[] {
  return [
    'Return ONLY one JSON object with exactly these keys: {"title": string, "tags": string[13], "intro": string}',
    "title: at most 140 characters. Never include \"Painted or Unpainted\" or any phrase listing both finishes.",
    "tags: exactly 13 unique tags, lowercase, each at most 20 characters including spaces, only letters, numbers, spaces, apostrophes and hyphens.",
    "intro: only the opening paragraph of the description. No headings, no bullet points, no prices, no exact dimensions, no shipping promises.",
    "This is a PHYSICAL 3D printed figure shipped to the buyer. Never describe it as a digital file, STL, download or printable model.",
    "It is a decorative collectible for display, not a toy. Do not say it is suitable for children.",
    "Use only the facts given. Do not invent materials, paint brands, sizes, certifications or properties.",
    `Never claim any of these: ${Object.keys(RESTRICTED_CLAIMS).join(", ")}.`,
    franchise && !brandAllowed
      ? `Never mention the franchise, game or brand "${franchise}" or any other trademark in the title, tags or intro.`
      : "Do not mention other shops, brands or trademarks except a licensed franchise given in the facts.",
  ];
}

export function buildFigureListingPrompt(ctx: ListingContext, draft: FigureListingDraft, instructions?: string): { system: string; user: string } {
  const brandAllowed = figureBrandAllowed(ctx);
  const facts = {
    subject: ctx.spec.characterName?.trim() || ctx.product.name,
    productName: ctx.product.name,
    productKind: FIGURE_KIND_EN[figureKindOf(ctx.spec)],
    style: ctx.product.designStyle,
    primaryKeyword: ctx.product.primaryKeyword,
    theme: ctx.spec.shopSection,
    licensedFranchise: brandAllowed ? ctx.spec.franchise : null,
    finishes: ctx.finishes.map((f) => FINISH_LABELS_EN[f]),
    sizes: ctx.sizes.map((s) => s.label),
    requiresAssembly: ctx.spec.requiresAssembly,
    designer: ctx.spec.designerName,
    madeToOrder: true,
  };
  const system = composeSystemPrompt(instructions ?? DEFAULT_LISTING_INSTRUCTIONS.FIGURE_3D, figureLockedRules(ctx.spec.franchise, brandAllowed));
  const user = [
    "Product facts (JSON):",
    JSON.stringify(facts, null, 2),
    "",
    "Current template draft for reference (improve it, do not copy blindly):",
    JSON.stringify({ title: draft.title, tags: draft.tags, intro: draft.description.split("\n\n")[0] }, null, 2),
  ].join("\n");
  return { system, user };
}

const aiSchema = z.object({
  title: z.string().trim().min(10).max(400),
  tags: z.array(z.string()).min(1).max(40),
  intro: z.string().trim().min(40).max(2000),
});

export interface FigureAiResult {
  title: string;
  tags: string[];
  intro: string;
  notes: string[];
}

const DIGITAL = /\b(stl|digital (file|download)|printable (file|model)|instant download)\b/i;

/**
 * Model yanıtını ayrıştırır ve temizler. Bozuk yanıtta hata fırlatır (zincir bir
 * sonraki sağlayıcıya geçebilsin diye). Kurala uymayan başlık/giriş şablondan gelir.
 */
export function parseFigureAiListing(raw: unknown, ctx: ListingContext, draft: FigureListingDraft): FigureAiResult {
  const p = aiSchema.safeParse(raw);
  if (!p.success) throw new Error("AI yanıtı beklenen biçimde değil (title, tags, intro).");
  const limits = DEFAULT_ETSY_LIMITS;
  const notes: string[] = [];
  const brand = !figureBrandAllowed(ctx) && ctx.spec.franchise?.trim() ? ctx.spec.franchise.trim().toLowerCase() : null;
  const mentionsBrand = (s: string) => (brand ? s.toLowerCase().includes(brand) : false);
  const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

  let title = oneLine(p.data.title).replace(/^["']|["']$/g, "");
  const titleProblem = !validateTitle(title).valid
    ? "Etsy başlık kuralına uymadı"
    : mentionsBrand(title)
      ? "lisanssız seri/marka adı içeriyordu"
      : DIGITAL.test(title)
        ? "dijital dosya ifadesi içeriyordu"
        : checkPlaybookTitle(title).problems.length
          ? "iki bitişi (Painted or Unpainted) veya yer tutucu içeriyordu"
        : findUnverifiedClaims(title, []).length
          ? "doğrulanmamış iddia içeriyordu"
          : null;
  if (titleProblem) {
    notes.push(`AI başlığı ${titleProblem}; şablon başlığı kullanıldı.`);
    title = draft.title;
  }

  const tags: string[] = [];
  let dropped = 0;
  for (const t of p.data.tags.map(normalizeTag)) {
    const ok = t && [...t].length <= limits.maxTagLength && limits.tagPattern.test(t) && !mentionsBrand(t) && !DIGITAL.test(t) && !tags.includes(t);
    if (ok) tags.push(t);
    else if (t) dropped++;
    if (tags.length === limits.maxTags) break;
  }
  if (dropped) notes.push(`AI'nin ${dropped} etiketi kurala uymadığı için çıkarıldı (20 karakter, karakter seti, tekrar, marka veya dijital dosya).`);
  if (tags.length < limits.maxTags) {
    const before = tags.length;
    for (const t of draft.tags) {
      if (tags.length === limits.maxTags) break;
      if (!tags.includes(t)) tags.push(t);
    }
    if (tags.length > before) notes.push(`${tags.length - before} etiket şablondan tamamlandı.`);
  }

  let intro = p.data.intro.replace(/\s+/g, " ").trim();
  const claims = findUnverifiedClaims(intro, []);
  if (mentionsBrand(intro) || DIGITAL.test(intro) || claims.length) {
    notes.push(
      `AI giriş paragrafı ${claims.length ? `doğrulanmamış iddia (${claims.join(", ")})` : mentionsBrand(intro) ? "lisanssız marka adı" : "dijital dosya ifadesi"} içerdiği için şablon girişi kullanıldı.`,
    );
    intro = draft.description.split("\n\n")[0];
  }
  return { title, tags, intro, notes };
}

/** AI çıktısını şablon taslağıyla birleştirir: açıklamanın yalnızca giriş paragrafı değişir. */
export function mergeFigureAiListing(draft: FigureListingDraft, ai: Pick<FigureAiResult, "title" | "tags" | "intro">): FigureListingDraft {
  const sections = draft.description.split("\n\n");
  return { ...draft, title: ai.title, tags: ai.tags, description: [ai.intro, ...sections.slice(1)].join("\n\n") };
}

/** Kaydedilen AI ilanı (ürün başına en son üretim). */
export interface FigureListingAi {
  id: string;
  productId: string;
  title: string;
  tags: string[];
  intro: string;
  provider: string;
  model: string;
  notes: string[];
  createdAt: string;
  updatedAt: string;
}
