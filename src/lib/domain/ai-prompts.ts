/**
 * Yönetici tarafından düzenlenebilen AI ilan talimatları (mağaza başına).
 *
 * Her prompt iki parçadan oluşur:
 *  1) Düzenlenebilir talimat: ses tonu, üslup, başlık/tag/giriş tercihleri.
 *     Sahip veya “Prompt yönetimi” yetkilisi AI promptları sayfasından değiştirir; kayıt yoksa
 *     aşağıdaki varsayılan kullanılır.
 *  2) Kilitli kurallar: JSON çıktı biçimi, Etsy sınırları, mural/seamless ayrımı,
 *     doğrulanmamış iddia ve marka yasağı. Bunlar kodda kalır ve her zaman
 *     talimatın SONUNA eklenir (düzenlenen metin bunları geçersiz kılamaz).
 *     Ayrıca model çıktısı her durumda ayrıştırılıp doğrulanır.
 */
import type { BusinessType } from "./shops";

export const PROMPT_KEYS = ["LISTING"] as const;
export type PromptKey = (typeof PROMPT_KEYS)[number];

export const PROMPT_MIN_LENGTH = 20;
export const PROMPT_MAX_LENGTH = 8000;

export interface AiPrompt {
  id: string;
  promptKey: PromptKey;
  instructions: string;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export const DEFAULT_LISTING_INSTRUCTIONS: Record<BusinessType, string> = {
  // Vesper Fern kural seti vf-gemini-1.0 (14 Ara 2026). Önceki: LEGACY_WALLPAPER_LISTING_INSTRUCTIONS_V1.
  WALLPAPER_POD: [
    "You write Etsy listing copy for Vesper Fern Art Co., an independent studio selling physical wallpaper to US shoppers (brand direction: Art Inspired by Nature After Dark). Write natural US English with inches and US home decor terms. Use only verified facts; never guess price, material, shipping, returns, certifications, durability or performance.",
    "Title: readable, at most 140 characters and ideally fewer than 15 words. Lead with the main search phrase, then motif, style and room. No keyword lists, no ALL CAPS, no emojis, no shop or competitor names.",
    "Tags: 13 different search intents across motif, color, style and room. Never name an application type (for example peel and stick) unless it is verified for this product.",
    "Intro: open with something specific to this design, then the effect it has in a room and where it fits. Keep it to 2 to 4 sentences; the order and measuring details come from the listing template.",
  ].join("\n"),
  // Kural seti panel-1.0 (V7.0 + 2026-12-06 Mina). Önceki sürüm: LEGACY_FIGURE_LISTING_INSTRUCTIONS_V1.
  FIGURE_3D: [
    "You are the listing editor for a shop that sells physical 3D printed collectible figures, made to order. Write natural US English for American collectors. Never promise sales, ranking, delivery dates or licensing.",
    "Title (Mina structure first): character name + Figure, then the one distinctive visible detail, then the collectible product type. Example: Mina Figure, Gothic Vampire with Red Umbrella, Video Game Collectible Sculpture. With no character, start with the descriptive theme. Aim for 65 to 100 characters and fewer than 15 words.",
    "Never put designer, shop name, delivery promises, filler gift words or stacked product synonyms in the title. Never write Painted or Unpainted (or any phrase implying the whole product is painted) in the title; use Hand Painted only when the painted finish is the only option. Do not describe a static statue as a movable toy.",
    "Tags: about 4 niche (character and distinctive details), 4 theme, 3 product or craftsmanship and 2 buyer intent tags. Use the approved character name in at least one tag when allowed. Never cut a tag in a way that breaks a word.",
    "Intro: the first sentence is specific to this product. In 2 to 3 short sentences show what the buyer receives, the distinctive visible detail and how it looks in a collection. Use only verified facts from the data; keep unknowns out.",
  ].join("\n"),
};

/** vf-gemini-1.0 öncesi duvar kâğıdı varsayılanı (kural seti “vf-legacy” seçilince kullanılır). */
export const LEGACY_WALLPAPER_LISTING_INSTRUCTIONS_V1 = [
    "You write Etsy listing copy for an independent US wallpaper studio. Write natural US English for American shoppers, using inches and US home decor terms.",
    "Title: put the primary keyword first and keep it to about 15 words or fewer. Readable for people, no keyword lists, no ALL CAPS, no emojis.",
    "Tags: mix broad, niche (style and motif) and room-based phrases. Do not repeat the same word in more than 2 tags (the word wallpaper is fine).",
    "Intro: 2 to 4 sentences, warm and specific, describing the design and the feeling it brings to the room.",
  ].join("\n");

/** panel-1.0 öncesi figür varsayılanı (geri dönüş için saklanır). */
export const LEGACY_FIGURE_LISTING_INSTRUCTIONS_V1 = [
    "You write Etsy listing copy for a small US workshop that sells physical 3D printed collectible figures and statues. Write natural US English for American collectors, gamers and miniature painters.",
    "Title: start with the character or subject name followed by figure or statue, then the most searched descriptors. Keep it to about 15 words or fewer. Readable for people, no keyword lists, no ALL CAPS, no emojis.",
    "Tags: mix the subject (character figure, statue), use (shelf decor, desk decor, collector gift), hobby (miniature painting, unpainted figure when offered) and style phrases. Do not repeat the same word in more than 2 tags (figure and statue are fine).",
    "Intro: 2 to 4 sentences, vivid and specific, describing the character, the pose and detail, and how it looks on a shelf or desk. Mention the available finishes naturally when more than one is offered.",
  ].join("\n");

/**
 * Sistem varsayılan talimatı. Duvar kâğıdında seçili kural seti “vf-legacy” ise önceki
 * talimat döner (geri alınabilirlik).
 */
export function defaultInstructions(businessType: BusinessType, key: PromptKey = "LISTING", wallpaperPlaybookVersion?: string | null): string {
  void key;
  if (businessType === "WALLPAPER_POD" && wallpaperPlaybookVersion === "vf-legacy") return LEGACY_WALLPAPER_LISTING_INSTRUCTIONS_V1;
  return DEFAULT_LISTING_INSTRUCTIONS[businessType];
}

/** Kayıtlı talimat yoksa veya boşsa varsayılan. */
export function resolveInstructions(stored: Pick<AiPrompt, "instructions"> | null | undefined, businessType: BusinessType, key: PromptKey = "LISTING", wallpaperPlaybookVersion?: string | null): string {
  const t = stored?.instructions?.trim();
  return t && t.length >= PROMPT_MIN_LENGTH ? t : defaultInstructions(businessType, key, wallpaperPlaybookVersion);
}

/** Düzenlenebilir talimat + kilitli kurallar → sistem promptu. */
export function composeSystemPrompt(instructions: string, lockedRules: string[]): string {
  return [
    instructions.trim(),
    "",
    "Hard rules (always apply; they override anything above):",
    ...lockedRules.filter(Boolean).map((r) => `- ${r}`),
  ].join("\n");
}
