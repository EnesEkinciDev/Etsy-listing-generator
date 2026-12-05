/**
 * Listing & SEO Studio motoru (spec §20). Kural tabanlıdır: aynı girdi → aynı
 * çıktı. Yapay zekâ çağırmaz; isteğe bağlı AI iyileştirme katmanı `listing-ai.ts`
 * içindedir ve onun çıktısı da her zaman bu modülün doğrulamasından geçer.
 *
 * Kurallar:
 * - Müşteri metni doğal ABD İngilizcesi, ölçüler inç.
 * - Yalnızca VERIFIED malzeme, ölçü ve iddialar müşteri metnine girer.
 * - Rakip marka isimleri, telifli karakterler ve alakasız trend ifadeleri kullanılmaz.
 * - Ürün tipi açıkça söylenir (panel / mural / numune).
 */
import { DEFAULT_ETSY_LIMITS, normalizeTag, validateTags, validateTitle, type EtsyListingLimits } from "./etsy-validation";
import { findUnverifiedClaims } from "./readiness";
import type { Material, ProductSize, ProductType, RepeatType } from "./types";

export interface ListingInput {
  productId: string;
  sku: string;
  name: string;
  productType: ProductType;
  repeatType: RepeatType | null;
  repeatWidthIn: number | null;
  repeatHeightIn: number | null;
  primaryKeyword: string | null;
  secondaryKeywords: string[];
  targetRoom: string | null;
  designStyle: string | null;
  motifs: string[];
  paletteNames: string[];
  background: string | null;
  physicalScale: string | null;
  differentiationPoints: string[];
  /** Ürünün varyasyonlarında kullanılan malzemeler ve ölçüler. */
  materials: Material[];
  sizes: ProductSize[];
  processingTimeDays: number | null;
  /** Rakip mağaza adları: metinde geçmemeli. */
  competitorNames: string[];
  /** Keyword araştırmasından ek adaylar (ör. arama verisi olan ifadeler). */
  researchKeywords: string[];
  hasSampleVariant: boolean;
}

export interface GeneratedListing {
  title: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  tags: string[];
  description: string;
  attributes: Record<string, string>;
  categoryRecommendations: string[];
  variationRecommendations: string[];
  personalization: string | null;
  pinterest: { title: string; description: string }[];
  seoStrategy: string[];
  differentiation: string[];
  /** Motorun açıkça yaptığı varsayımlar / eksikler (yalnızca panel). */
  notes: string[];
}

const MURAL_TYPES: ProductType[] = ["WALLPAPER_MURAL"];
const cap = (s: string) => s.replace(/\b\p{L}/gu, (c) => c.toUpperCase());
const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const uniq = <T,>(xs: T[]) => [...new Set(xs)];
const lc = (s: string) => s.toLowerCase();

export function productNoun(t: ProductType): { short: string; long: string } {
  switch (t) {
    case "WALLPAPER_MURAL":
      return { short: "Wall Mural", long: "wallpaper mural" };
    case "SAMPLE":
      return { short: "Wallpaper Sample", long: "wallpaper sample" };
    case "STRIPE":
      return { short: "Striped Wallpaper", long: "striped wallpaper" };
    case "HALF_WALL":
    case "TWO_SECTION":
      return { short: "Two-Tone Wallpaper", long: "two-section wallpaper" };
    case "BORDER_INTEGRATED":
      return { short: "Wallpaper With Border", long: "wallpaper with an integrated border" };
    default:
      return { short: "Wallpaper", long: "wallpaper" };
  }
}

/** Basit, deterministik seçim (aynı ürün → aynı varyant). */
function pick<T>(seed: string, xs: T[]): T {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return xs[h % xs.length];
}

export const verifiedMaterials = (i: ListingInput) => i.materials.filter((m) => m.verification === "VERIFIED" && m.active);
const verifiedSizes = (i: ListingInput) => i.sizes.filter((s) => s.verification === "VERIFIED" && s.active);
/** Malzemelerin belgeyle doğrulanmış iddiaları (müşteri metninde kullanılabilir). */
export const approvedClaims = (materials: Material[]) =>
  uniq(materials.filter((m) => m.verification === "VERIFIED").flatMap((m) => m.claims.filter((c) => c.verified).map((c) => lc(c.claim))));

export function scrubCompetitors(s: string, names: string[]) {
  let out = s;
  // Yalnızca satır içi boşluklar daraltılır; açıklamadaki bölüm satırları korunur
  for (const n of names) if (n.trim().length >= 3) out = out.replace(new RegExp(n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "").replace(/[ \t]{2,}/g, " ");
  return out.trim();
}

export function buildTitle(i: ListingInput): string {
  const noun = productNoun(i.productType);
  const primary = clean(i.primaryKeyword) || `${clean(i.designStyle)} ${noun.long}`.trim();
  const motif = i.motifs[0] ? cap(i.motifs[0]) : null;
  const room = i.targetRoom ? cap(clean(i.targetRoom)) : null;
  const color = i.paletteNames[0] ? cap(i.paletteNames[0]) : null;
  const typeBit = MURAL_TYPES.includes(i.productType) ? "Wall Mural" : i.productType === "SAMPLE" ? "Sample" : "Wallpaper";
  const head = cap(primary).replace(new RegExp(`\\b${typeBit}\\b`, "i"), "").trim();
  const variants = [
    [`${head} ${typeBit}`, motif && !lc(head).includes(lc(motif)) ? `${motif} Design` : null, room ? `for ${room}` : null, color ? `${color} Tones` : null],
    [`${head} ${typeBit}`, room ? `${room} Accent Wall` : "Accent Wall Decor", motif && !lc(head).includes(lc(motif)) ? motif : null],
    [color ? `${color} ${head} ${typeBit}` : `${head} ${typeBit}`, motif && !lc(head).includes(lc(motif)) ? `${motif} Pattern` : null, room ? `${room} Decor` : null],
  ];
  const parts = pick(i.productId, variants).filter(Boolean) as string[];
  let title = parts[0];
  for (const p of parts.slice(1)) {
    const next = `${title}, ${p}`;
    if (next.length > 110) break;
    title = next;
  }
  return scrubCompetitors(title.replace(/\s+/g, " "), i.competitorNames);
}

export function buildTags(i: ListingInput, limits: EtsyListingLimits = DEFAULT_ETSY_LIMITS): string[] {
  const noun = productNoun(i.productType).long;
  const mural = MURAL_TYPES.includes(i.productType);
  const candidates = [
    clean(i.primaryKeyword),
    ...i.secondaryKeywords,
    ...i.researchKeywords,
    ...i.motifs.map((m) => `${m} ${mural ? "mural" : "wallpaper"}`),
    ...i.paletteNames.map((c) => `${c} wallpaper`),
    i.designStyle ? `${i.designStyle} wallpaper` : "",
    i.targetRoom ? `${i.targetRoom} wallpaper` : "",
    i.targetRoom ? `${i.targetRoom} decor` : "",
    mural ? "wall mural" : "accent wall",
    mural ? "large wall mural" : "feature wall",
    i.productType === "SAMPLE" ? "wallpaper sample" : "",
    noun,
    "statement wall",
    "home wall decor",
    ...i.motifs.map((m) => `${m} decor`),
    ...i.motifs,
    // Yalnızca doğrulanmış malzeme adları (iddia değil, seçenek adı)
    ...verifiedMaterials(i).map((m) => m.name),
    i.hasSampleVariant ? "wallpaper sample" : "",
    // Nötr, doğru ve ürüne özgü olmayan son yedekler (seyrek brief'te 13 slotu doldurmak için)
    "interior decor",
    "room makeover",
    "home renovation",
    "decorative print",
    "made to order decor",
    "housewarming idea",
    "printed wallpaper",
    "pattern wallpaper",
    "interior design",
    "home styling",
  ];
  const tags: string[] = [];
  const seenWordsCount = new Map<string, number>();
  for (const raw of candidates) {
    const t = normalizeTag(scrubCompetitors(lc(clean(raw)), i.competitorNames));
    if (!t || [...t].length > limits.maxTagLength || !limits.tagPattern.test(t) || tags.includes(t)) continue;
    // Aynı kelime en fazla 2 tag'de (validateTags 3+ tekrarı stuffing sayar)
    const words = t.split(" ").filter((w) => w.length > 2 && w !== "wallpaper");
    if (words.some((w) => (seenWordsCount.get(w) ?? 0) >= 2)) continue;
    words.forEach((w) => seenWordsCount.set(w, (seenWordsCount.get(w) ?? 0) + 1));
    tags.push(t);
    if (tags.length === limits.maxTags) break;
  }
  return tags;
}

function fmtSize(s: ProductSize) {
  return s.heightIn ? `${s.widthIn} × ${s.heightIn} in` : `${s.widthIn} in wide`;
}

/** Açıklamanın ilk paragrafındaki ürün tipi cümlesi (AI katmanı da korur). */
export function productTypeSentence(t: ProductType): string {
  if (MURAL_TYPES.includes(t)) return "It is one continuous artwork printed to fit your wall, not a repeating pattern.";
  if (t === "SAMPLE") return "This listing is for a sample so you can check color and texture before ordering.";
  return "The pattern repeats seamlessly across panels for a continuous look on your wall.";
}

export function buildDescription(i: ListingInput): { text: string; notes: string[] } {
  const notes: string[] = [];
  const noun = productNoun(i.productType);
  const mural = MURAL_TYPES.includes(i.productType);
  const sample = i.productType === "SAMPLE";
  const mats = verifiedMaterials(i);
  const sizes = verifiedSizes(i);
  const motifs = i.motifs.length ? i.motifs.join(", ") : null;
  const colors = i.paletteNames.length ? i.paletteNames.join(", ") : null;
  const s: string[] = [];

  s.push(
    `${i.name} is a ${clean(i.designStyle) ? `${clean(i.designStyle)} ` : ""}${noun.long}${motifs ? ` featuring ${motifs}` : ""}. ${productTypeSentence(i.productType)}`,
  );

  const design: string[] = [];
  if (!mural && i.repeatWidthIn && i.repeatHeightIn) design.push(`Pattern repeat: ${i.repeatWidthIn} × ${i.repeatHeightIn} in${i.repeatType && i.repeatType !== "STRAIGHT" && i.repeatType !== "NONE" ? ` (${i.repeatType === "HALF_DROP" ? "half-drop" : i.repeatType.toLowerCase()} match)` : " (straight match)"}.`);
  if (i.physicalScale) design.push(`Scale: ${clean(i.physicalScale)}.`);
  if (i.background) design.push(`Background: ${clean(i.background)}.`);
  s.push(`DESIGN DETAILS\n${design.length ? design.map((d) => `• ${d}`).join("\n") : "• Original artwork designed by our studio."}`);

  s.push(
    `COLORS & STYLING\n${colors ? `• Palette: ${colors}.\n` : ""}• Pairs well with natural wood, linen and simple, low furniture.\n• Colors may vary slightly between screens and print materials; order a sample to check in your own light.`,
  );
  s.push(`WHERE TO USE IT\n• ${i.targetRoom ? `${cap(clean(i.targetRoom))}, ` : ""}accent walls, entryways, bedrooms and powder rooms.`);

  s.push(
    `WHAT YOU RECEIVE\n• ${
      mural
        ? "One mural printed in vertical panels to the size you select. Panels are numbered for installation."
        : sample
          ? "One wallpaper sample. It is not enough to cover a wall."
          : "Wallpaper panels in the size and quantity you select. Measure your wall before ordering."
    }`,
  );

  if (mats.length) s.push(`MATERIAL OPTIONS\n${mats.map((m) => `• ${m.name}${m.description ? `: ${clean(m.description)}` : ""}`).join("\n")}`);
  else notes.push("Doğrulanmış malzeme yok: açıklamada malzeme bölümü boş. Printseekers'tan malzeme bilgisi doğrulanmalı.");

  if (sizes.length) s.push(`SIZE GUIDE\n${sizes.map((z) => `• ${z.label}: ${fmtSize(z)}`).join("\n")}\n• Add about 2–4 in to your wall height for trimming.`);
  else notes.push("Doğrulanmış ölçü yok: ölçü tablosu eklenmedi.");

  s.push(
    `HOW TO ORDER\n1. Measure the width and height of your wall in inches.\n2. Choose your ${mural ? "mural size" : "size"} and material from the menus.\n3. Send us a message if your wall is an unusual shape — we're happy to help.`,
  );
  if (i.hasSampleVariant && !sample) s.push("SAMPLES\n• A sample option is available so you can check color and texture before ordering the full size.");
  s.push("INSTALLATION\n• Follow the installation instructions for the material you choose. We recommend a professional installer for large walls.");
  if (i.processingTimeDays) s.push(`PRODUCTION & SHIPPING\n• Made to order. Production takes about ${i.processingTimeDays} business days before shipping.`);
  else {
    s.push("PRODUCTION & SHIPPING\n• Made to order after you purchase.");
    notes.push("Üretim süresi girilmedi: açıklamada süre belirtilmedi.");
  }
  s.push(
    `IMPORTANT NOTES\n• Room images are digital mockups to show the design and scale; they are not photos of a finished installation.\n• ${mural ? "Each mural is printed to order in the size you select." : "Order all panels for one wall together so they come from the same print run."}`,
  );

  const text = scrubCompetitors(s.join("\n\n"), i.competitorNames);
  return { text, notes };
}

export function buildAltTexts(i: ListingInput, slots: string[]): string[] {
  const base = `${i.name} ${productNoun(i.productType).long}`;
  const colors = i.paletteNames.slice(0, 2).join(" and ");
  return slots.map((slot) => {
    switch (slot) {
      case "HERO":
        return `${base}${colors ? ` in ${colors}` : ""} on an accent wall in a ${clean(i.targetRoom) || "living room"} (digital mockup)`;
      case "WIDE":
        return `Wide room view of ${base} covering a full wall (digital mockup)`;
      case "FLAT":
        return `Flat preview of the ${i.name} pattern${i.motifs.length ? ` showing ${i.motifs.slice(0, 3).join(", ")}` : ""}`;
      case "DETAIL":
        return `Close-up of the printed ${i.name} wallpaper texture`;
      case "SECONDARY":
        return `${base} in a second room setting (digital mockup)`;
      case "SIZE_GUIDE":
        return `Size and panel guide for ${base}`;
      case "MATERIAL_GUIDE":
        return `Material options for ${base}`;
      case "SAMPLE_GUIDE":
        return `Sample and installation guide for ${base}`;
      default:
        return base;
    }
  });
}

export function generateListing(i: ListingInput, limits: EtsyListingLimits = DEFAULT_ETSY_LIMITS): GeneratedListing {
  const mural = MURAL_TYPES.includes(i.productType);
  const title = buildTitle(i);
  const tags = buildTags(i, limits);
  const { text, notes } = buildDescription(i);
  const primary = clean(i.primaryKeyword) || lc(`${clean(i.designStyle)} ${productNoun(i.productType).long}`.trim());
  const secondary = uniq([...i.secondaryKeywords, ...i.researchKeywords].map((k) => lc(clean(k))).filter((k) => k && k !== primary)).slice(0, 8);
  if (!i.primaryKeyword) notes.push("Birincil keyword yok; stil + ürün tipinden türetildi. Araştırma verisiyle doğrulayın.");
  if (tags.length < limits.maxTags) notes.push(`Yalnızca ${tags.length}/${limits.maxTags} tag üretilebildi; keyword araştırmasından ifade ekleyin.`);
  const mats = verifiedMaterials(i);
  const attributes: Record<string, string> = {
    "Primary color": i.paletteNames[0] ? cap(i.paletteNames[0]) : "",
    "Secondary color": i.paletteNames[1] ? cap(i.paletteNames[1]) : "",
    Room: i.targetRoom ? cap(clean(i.targetRoom)) : "",
    Style: i.designStyle ? cap(clean(i.designStyle)) : "",
    Pattern: mural ? "Scenic" : i.motifs[0] ? cap(i.motifs[0]) : "",
    "Wallpaper type": mats.map((m) => m.name).join(" / "),
  };
  for (const k of Object.keys(attributes)) if (!attributes[k]) delete attributes[k];
  return {
    title,
    primaryKeyword: primary,
    secondaryKeywords: secondary,
    tags,
    description: text,
    attributes,
    categoryRecommendations: mural
      ? ["Home & Living > Home Décor > Wall Décor > Wall Decals & Murals", "Home & Living > Home Décor > Wallpaper"]
      : ["Home & Living > Home Décor > Wallpaper", "Home & Living > Home Décor > Wall Décor"],
    variationRecommendations: ["Size (verified sizes only)", "Material (verified materials only)", ...(i.hasSampleVariant ? [] : ["Consider a sample option as a size variation"])],
    personalization: mural ? "Need a custom size? Enter your wall width × height in inches (optional)." : null,
    pinterest: [
      { title: `${i.name} ${cap(productNoun(i.productType).long)} for a ${clean(i.targetRoom) || "Statement"} Wall`.slice(0, 100), description: `${clean(i.designStyle) ? cap(clean(i.designStyle)) + " " : ""}${productNoun(i.productType).long}${i.motifs.length ? ` with ${i.motifs.slice(0, 3).join(", ")}` : ""}. Ideas for ${clean(i.targetRoom) || "accent walls"} and cozy interiors.`.slice(0, 500) },
      { title: `${i.paletteNames[0] ? cap(i.paletteNames[0]) + " " : ""}${cap(productNoun(i.productType).long)} Ideas`.slice(0, 100), description: `See how ${i.name} looks in a real-size room mockup. Order a sample to check colors at home.`.slice(0, 500) },
    ],
    seoStrategy: [
      `Birincil keyword başlığın başında: “${primary}”.`,
      "Tag dağılımı: geniş (ör. accent wall), niş (motif/stil) ve oda bazlı ifadeler birlikte.",
      "Aynı kelime en fazla iki tag'de; rakip/marka adı yok.",
      "Arama hacmi verisi olmayan ifadeler araştırma verisiyle doğrulanana kadar ‘tahmini’ kabul edilir.",
    ],
    differentiation: i.differentiationPoints.length ? i.differentiationPoints : ["Orijinal stüdyo çizimi", "Fiziksel ölçeği gösteren oda mockup'ları ve ölçü rehberi"],
    notes,
  };
}

// ───────────────────────────── Doğrulama raporu ─────────────────────────────

export type ListingIssueLevel = "error" | "warn" | "info";
export interface ListingIssue {
  level: ListingIssueLevel;
  field: string;
  message: string;
}

export interface ListingDraft {
  title: string;
  tags: string[];
  description: string;
  altTexts: string[];
  primaryKeyword: string | null;
}

export interface ValidationContext {
  productType: ProductType;
  approvedClaims: string[];
  competitorNames: string[];
  verifiedMaterialCount: number;
  verifiedSizeCount: number;
  limits?: EtsyListingLimits;
}

export const TRADEMARK_TERMS = /\b(disney|marvel|pokemon|pokémon|harry potter|star wars|hello kitty|william morris|liberty london|de gournay|house of hackney|schumacher|farrow\s*&?\s*ball)\b/i;

export function validateListing(d: ListingDraft, ctx: ValidationContext): { valid: boolean; issues: ListingIssue[]; tagLengths: { tag: string; length: number }[] } {
  const limits = ctx.limits ?? DEFAULT_ETSY_LIMITS;
  const issues: ListingIssue[] = [];
  const t = validateTitle(d.title, limits);
  for (const p of t.problems) issues.push({ level: "error", field: "title", message: p });
  const words = d.title.trim().split(/\s+/).filter(Boolean).length;
  if (words > 15) issues.push({ level: "warn", field: "title", message: `Başlık ${words} kelime; Etsy kısa, okunabilir başlık öneriyor (~15 kelime altı).` });
  if (d.primaryKeyword && !lc(d.title).includes(lc(d.primaryKeyword).split(" ")[0])) issues.push({ level: "warn", field: "title", message: "Birincil keyword başlıkta geçmiyor." });

  const tv = validateTags(d.tags, limits);
  for (const iss of tv.issues)
    issues.push({ level: "error", field: "tags", message: `“${iss.tag}”: ${iss.problem === "TOO_LONG" ? `${iss.length} karakter (en fazla ${limits.maxTagLength})` : iss.problem === "DUPLICATE" ? "tekrar ediyor" : iss.problem === "EMPTY" ? "boş" : "geçersiz karakter"}` });
  if (tv.tooMany) issues.push({ level: "error", field: "tags", message: `En fazla ${limits.maxTags} tag kullanılabilir (${d.tags.length}).` });
  if (tv.overusedWords.length) issues.push({ level: "warn", field: "tags", message: `Aynı kelime 3+ tag'de: ${tv.overusedWords.join(", ")} (keyword stuffing).` });
  if (d.tags.length < limits.maxTags) issues.push({ level: "warn", field: "tags", message: `${d.tags.length}/${limits.maxTags} tag kullanılıyor.` });

  const all = [d.title, d.description, ...d.tags, ...d.altTexts].join("\n");
  const claims = findUnverifiedClaims(all, ctx.approvedClaims);
  for (const c of claims) issues.push({ level: "error", field: "claims", message: `Doğrulanmamış iddia: “${c}”.` });
  for (const n of ctx.competitorNames) if (n.trim().length >= 3 && lc(all).includes(lc(n.trim()))) issues.push({ level: "error", field: "competitors", message: `Rakip adı geçiyor: “${n}”.` });
  const tm = all.match(TRADEMARK_TERMS);
  if (tm) issues.push({ level: "error", field: "trademark", message: `Marka/telifli ifade: “${tm[0]}”.` });

  const desc = lc(d.description);
  const mural = ctx.productType === "WALLPAPER_MURAL";
  if (mural && !/mural/.test(desc)) issues.push({ level: "error", field: "description", message: "Açıklama ürünün mural olduğunu söylemiyor." });
  if (ctx.productType === "SAMPLE" && !/sample/.test(desc)) issues.push({ level: "error", field: "description", message: "Açıklama ürünün numune olduğunu söylemiyor." });
  if (!mural && ctx.productType !== "SAMPLE" && /\bmural\b/.test(lc(d.title))) issues.push({ level: "error", field: "title", message: "Seamless ürün başlığında “mural” geçiyor (seamless ve mural karışmaz)." });
  if (!/mockup/.test(desc)) issues.push({ level: "warn", field: "description", message: "Oda görsellerinin dijital mockup olduğu belirtilmemiş." });
  if (ctx.verifiedMaterialCount === 0) issues.push({ level: "error", field: "materials", message: "Doğrulanmış malzeme yok; malzeme bilgisi müşteriye verilemez." });
  if (ctx.verifiedSizeCount === 0) issues.push({ level: "error", field: "sizes", message: "Doğrulanmış ölçü yok; ölçü tablosu eksik." });
  if (d.description.length > 0 && d.description.length < 400) issues.push({ level: "warn", field: "description", message: "Açıklama çok kısa; müşterinin sorularını yanıtlamayabilir." });
  d.altTexts.forEach((a, k) => {
    if ([...a].length > 500) issues.push({ level: "warn", field: "altTexts", message: `Alt text ${k + 1} 500 karakteri aşıyor.` });
  });
  return { valid: !issues.some((i) => i.level === "error"), issues, tagLengths: d.tags.map((tag) => ({ tag, length: [...tag].length })) };
}
