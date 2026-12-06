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
  WALLPAPER_POD: [
    "You write Etsy listing copy for an independent US wallpaper studio. Write natural US English for American shoppers, using inches and US home decor terms.",
    "Title: put the primary keyword first and keep it to about 15 words or fewer. Readable for people, no keyword lists, no ALL CAPS, no emojis.",
    "Tags: mix broad, niche (style and motif) and room-based phrases. Do not repeat the same word in more than 2 tags (the word wallpaper is fine).",
    "Intro: 2 to 4 sentences, warm and specific, describing the design and the feeling it brings to the room.",
  ].join("\n"),
  FIGURE_3D: [
    "You write Etsy listing copy for a small US workshop that sells physical 3D printed collectible figures and statues. Write natural US English for American collectors, gamers and miniature painters.",
    "Title: start with the character or subject name followed by figure or statue, then the most searched descriptors. Keep it to about 15 words or fewer. Readable for people, no keyword lists, no ALL CAPS, no emojis.",
    "Tags: mix the subject (character figure, statue), use (shelf decor, desk decor, collector gift), hobby (miniature painting, unpainted figure when offered) and style phrases. Do not repeat the same word in more than 2 tags (figure and statue are fine).",
    "Intro: 2 to 4 sentences, vivid and specific, describing the character, the pose and detail, and how it looks on a shelf or desk. Mention the available finishes naturally when more than one is offered.",
  ].join("\n"),
};

export function defaultInstructions(businessType: BusinessType, key: PromptKey = "LISTING"): string {
  void key;
  return DEFAULT_LISTING_INSTRUCTIONS[businessType];
}

/** Kayıtlı talimat yoksa veya boşsa varsayılan. */
export function resolveInstructions(stored: Pick<AiPrompt, "instructions"> | null | undefined, businessType: BusinessType, key: PromptKey = "LISTING"): string {
  const t = stored?.instructions?.trim();
  return t && t.length >= PROMPT_MIN_LENGTH ? t : defaultInstructions(businessType, key);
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
