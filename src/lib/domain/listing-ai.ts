/**
 * İlan metni için AI iyileştirme katmanı (saf mantık; ağ çağrısı yapmaz).
 *
 * Akış: kural motoru taslağı (generateListing) → bu modül prompt'u kurar →
 * herhangi bir sağlayıcı yanıt verir → yanıt ayrıştırılır, Etsy kurallarına göre
 * temizlenir ve taslakla birleştirilir → sonuç yine `validateListing`'den geçer.
 *
 * AI yalnızca başlığı, 13 tag'i ve açıklamanın giriş paragrafını yazar.
 * Malzeme, ölçü tablosu, üretim ve uyarı bölümleri kural motorundan
 * (doğrulanmış verilerden) aynen gelir; böylece model ölçü veya malzeme uyduramaz.
 */
import { z } from "zod";
import { DEFAULT_ETSY_LIMITS, normalizeTag, type EtsyListingLimits } from "./etsy-validation";
import { productNoun, productTypeSentence, scrubCompetitors, verifiedMaterials, type GeneratedListing, type ListingInput } from "./listing-engine";
import { RESTRICTED_CLAIMS } from "./readiness";

const MURAL = "WALLPAPER_MURAL";

export function buildListingPrompt(i: ListingInput, draft: GeneratedListing, approvedClaims: string[]): { system: string; user: string } {
  const noun = productNoun(i.productType);
  const mural = i.productType === MURAL;
  const forbidden = Object.keys(RESTRICTED_CLAIMS).filter((c) => !approvedClaims.includes(c));
  const facts = {
    productName: i.name,
    productType: noun.long,
    isMural: mural,
    isSample: i.productType === "SAMPLE",
    style: i.designStyle,
    motifs: i.motifs,
    colors: i.paletteNames,
    background: i.background,
    targetRoom: i.targetRoom,
    scale: i.physicalScale,
    primaryKeyword: draft.primaryKeyword,
    secondaryKeywords: draft.secondaryKeywords,
    researchKeywords: i.researchKeywords.slice(0, 20),
    verifiedMaterials: verifiedMaterials(i).map((m) => m.name),
    verifiedClaims: approvedClaims,
    differentiation: i.differentiationPoints,
  };
  const system = [
    "You write Etsy listing copy for an independent US wallpaper studio. Write natural US English for American shoppers, using inches and US home decor terms.",
    "Return ONLY one JSON object with exactly these keys:",
    '{"title": string, "tags": string[13], "intro": string}',
    "Rules:",
    "- title: at most 140 characters and about 15 words or fewer. Put the primary keyword first. Readable for people, no keyword lists, no ALL CAPS, no emojis.",
    "- tags: exactly 13 unique tags, lowercase, each at most 20 characters including spaces, only letters, numbers, spaces, apostrophes and hyphens. Mix broad, niche (style/motif) and room-based phrases. Do not repeat the same word in more than 2 tags (the word wallpaper is fine).",
    "- intro: the opening paragraph of the description, 2 to 4 sentences, warm and specific, describing the design and the feeling it brings to the room. No headings, no bullet points, no prices, no sizes, no shipping promises.",
    mural
      ? "- This product is a wall mural: one continuous artwork, not a repeating pattern. Say mural."
      : "- This product is a seamless repeating wallpaper, NOT a mural. Never use the word mural.",
    "- Use only the facts given. Do not invent materials, finishes, installation methods, certifications or properties.",
    forbidden.length ? `- Never claim any of these: ${forbidden.join(", ")}.` : "",
    "- Do not mention other shops, brands, designers, trademarks or copyrighted characters.",
  ]
    .filter(Boolean)
    .join("\n");
  const user = [
    "Product facts (JSON):",
    JSON.stringify(facts, null, 2),
    "",
    "Current rule-based draft for reference (improve it, do not copy blindly):",
    JSON.stringify({ title: draft.title, tags: draft.tags, intro: draft.description.split("\n\n")[0] }, null, 2),
  ].join("\n");
  return { system, user };
}

const aiSchema = z.object({
  title: z.string().trim().min(10).max(400),
  tags: z.array(z.string()).min(1).max(40),
  intro: z.string().trim().min(40).max(2000),
});
export type AiListingOutput = z.infer<typeof aiSchema>;

export interface AiListingResult {
  title: string;
  tags: string[];
  intro: string;
  /** Temizlik sırasında yapılan düzeltmeler (yalnızca panel). */
  notes: string[];
}

/**
 * Model yanıtını ayrıştırır ve Etsy kurallarına göre temizler. Bozuk yanıtta
 * hata fırlatır (zincir bir sonraki sağlayıcıya geçebilsin diye).
 */
export function parseAiListing(raw: unknown, i: ListingInput, draft: GeneratedListing, limits: EtsyListingLimits = DEFAULT_ETSY_LIMITS): AiListingResult {
  const p = aiSchema.safeParse(raw);
  if (!p.success) throw new Error("AI yanıtı beklenen biçimde değil (title, tags, intro).");
  const notes: string[] = [];
  const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

  let title = scrubCompetitors(oneLine(p.data.title).replace(/^["']|["']$/g, ""), i.competitorNames);
  if ([...title].length > limits.maxTitleLength) {
    notes.push(`AI başlığı ${[...title].length} karakterdi; kural motorunun başlığı kullanıldı.`);
    title = draft.title;
  }

  const competitors = i.competitorNames.map((n) => n.trim().toLowerCase()).filter((n) => n.length >= 3);
  const tags: string[] = [];
  let dropped = 0;
  for (const t of p.data.tags.map(normalizeTag)) {
    const ok = t && [...t].length <= limits.maxTagLength && limits.tagPattern.test(t) && !competitors.some((c) => t.includes(c)) && !tags.includes(t);
    if (ok) tags.push(t);
    else if (t) dropped++;
    if (tags.length === limits.maxTags) break;
  }
  if (dropped) notes.push(`AI'nin ${dropped} tag'i kurala uymadığı için çıkarıldı (20 karakter, karakter seti, tekrar veya rakip adı).`);
  if (tags.length < limits.maxTags) {
    const before = tags.length;
    for (const t of draft.tags) {
      if (tags.length === limits.maxTags) break;
      if (!tags.includes(t)) tags.push(t);
    }
    if (tags.length > before) notes.push(`${tags.length - before} tag kural motorundan tamamlandı.`);
  }

  const intro = scrubCompetitors(p.data.intro.replace(/[ \t]+/g, " ").replace(/\n{2,}/g, "\n").trim(), i.competitorNames);
  return { title, tags, intro, notes };
}

/** AI çıktısını kural taslağıyla birleştirir: açıklamanın yalnızca giriş paragrafı değişir. */
export function mergeAiListing(draft: GeneratedListing, ai: AiListingResult, i: ListingInput): GeneratedListing {
  const sections = draft.description.split("\n\n");
  // Ürün tipi cümlesi (mural / numune / seamless) kural motorundan aynen korunur
  const typeLine = productTypeSentence(i.productType);
  const intro = ai.intro.toLowerCase().includes(typeLine.toLowerCase()) ? ai.intro : `${ai.intro} ${typeLine}`;
  const description = [intro, ...sections.slice(1)].join("\n\n");
  return { ...draft, title: ai.title, tags: ai.tags, description, notes: [...draft.notes, ...ai.notes] };
}
