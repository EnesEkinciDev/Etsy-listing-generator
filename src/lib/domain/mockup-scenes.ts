/**
 * Mockup sahne kütüphanesi ve sanat yönetimi (spec §16).
 * - Her ürün için uygun sahneler otomatik önerilir; tüm sahneler kullanılmaz.
 * - Aşama 1 (boş oda) prompt'u yalnızca DUVAR KÂĞIDI OLMAYAN boş duvarlı oda
 *   ister; desen asla görsel üretim aracına verilmez.
 * - Aynı mobilya kombinasyonunun tekrarını azaltmak için stil öğeleri ürüne
 *   göre deterministik olarak döndürülür.
 */
import type { ProductType } from "./types";

export const SCENES = [
  { key: "AMERICAN_LIVING_ROOM", label: "American Living Room", room: "living room", feature: "main sofa wall" },
  { key: "ENGLISH_COUNTRY_BEDROOM", label: "English Country Bedroom", room: "bedroom", feature: "wall behind the headboard" },
  { key: "EUROPEAN_DINING_ROOM", label: "European Dining Room", room: "dining room", feature: "wall behind the dining table" },
  { key: "VICTORIAN_SITTING_ROOM", label: "Victorian Sitting Room", room: "sitting room", feature: "wall behind a single armchair" },
  { key: "HERITAGE_ENTRYWAY", label: "Heritage Entryway", room: "entryway", feature: "wall above a narrow console" },
  { key: "READING_NOOK", label: "Reading Nook", room: "reading nook", feature: "wall beside a reading chair" },
  { key: "HOME_OFFICE", label: "Home Office", room: "home office", feature: "wall behind the desk" },
  { key: "NURSERY", label: "Nursery", room: "nursery", feature: "wall behind the crib" },
  { key: "POWDER_ROOM", label: "Powder Room", room: "powder room", feature: "wall behind the vanity" },
  { key: "JAPANDI_BEDROOM", label: "Japandi Bedroom", room: "bedroom", feature: "wall behind a low platform bed" },
  { key: "MODERN_ORGANIC", label: "Modern Organic Interior", room: "living space", feature: "feature wall" },
  { key: "GRANDMILLENNIAL", label: "Grandmillennial Interior", room: "living room", feature: "wall behind a skirted sofa" },
  { key: "COTTAGE_KITCHEN", label: "Cottage Kitchen", room: "kitchen", feature: "breakfast nook wall" },
  { key: "BOUTIQUE_HOTEL", label: "Boutique Hotel Interior", room: "hotel room", feature: "wall behind the bed" },
  { key: "ARCHITECTURAL_CLOSE_UP", label: "Architectural Close-Up", room: "room corner", feature: "wall section with baseboard and trim" },
] as const;
export type SceneKey = (typeof SCENES)[number]["key"];
export const SCENE_KEYS = SCENES.map((s) => s.key) as [SceneKey, ...SceneKey[]];
export const sceneLabel = (k: string) => SCENES.find((s) => s.key === k)?.label ?? k;

export const STYLE_PROFILES = {
  LIGHT_BOTANICAL: { label: "Light Botanical", items: ["natural oak", "linen upholstery", "ivory ceramic vase", "soft daylight", "woven jute rug", "pale oak side table"] },
  DARK_BOTANICAL: { label: "Dark Botanical", items: ["walnut furniture", "aged brass lamp", "matte stone side table", "muted accent cushions", "readable soft shadows", "deep olive throw"] },
  VINTAGE_FLORAL: { label: "Vintage Floral", items: ["antique wood dresser", "muted floral fabric", "English country styling", "faded rug", "brass candlestick", "painted wood chair"] },
  JAPANESE_BOTANICAL: { label: "Japanese Botanical", items: ["walnut low table", "natural oak bench", "minimal decoration", "paper lantern", "stoneware vase", "tatami-inspired rug"] },
  FOREST_MURAL: { label: "Forest Mural", items: ["natural wood bench", "low furniture", "unobstructed scenic wall", "wool rug", "simple linen cushions"] },
  NURSERY: { label: "Nursery", items: ["child-friendly muted colors", "natural wood crib", "cotton textiles", "uncluttered decoration", "soft wool rug", "safe realistic styling"] },
  NEUTRAL: { label: "Neutral", items: ["simple low furniture", "linen textiles", "natural wood", "soft daylight", "one ceramic accent"] },
} as const;
export type StyleProfile = keyof typeof STYLE_PROFILES;

export interface SceneProductInfo {
  id: string;
  name: string;
  productType: ProductType;
  designStyle: string | null;
  targetRoom: string | null;
  primaryKeyword: string | null;
}

const text = (p: SceneProductInfo) => [p.name, p.designStyle, p.targetRoom, p.primaryKeyword].filter(Boolean).join(" ").toLowerCase();

export function detectStyleProfile(p: SceneProductInfo): StyleProfile {
  const t = text(p);
  if (/nursery|kid|baby|child/.test(t)) return "NURSERY";
  if (p.productType === "WALLPAPER_MURAL" && /forest|tree|woodland|mountain|landscape|scenic/.test(t)) return "FOREST_MURAL";
  if (/japan|japanese|chinoiserie|sumi|zen|wabi|kimono/.test(t)) return "JAPANESE_BOTANICAL";
  if (/vintage|victorian|english|cottage|chintz|grandmillennial|toile/.test(t) && /flor|rose|bloom|botan/.test(t)) return "VINTAGE_FLORAL";
  if (/dark|moody|black|navy|deep|noir|midnight/.test(t)) return "DARK_BOTANICAL";
  if (/botan|leaf|fern|flor|garden|vine|palm/.test(t)) return "LIGHT_BOTANICAL";
  return "NEUTRAL";
}

const ROOM_HINTS: [RegExp, SceneKey[]][] = [
  [/nursery|kid|baby|child/, ["NURSERY", "READING_NOOK"]],
  [/bed(room)?/, ["ENGLISH_COUNTRY_BEDROOM", "JAPANDI_BEDROOM", "BOUTIQUE_HOTEL"]],
  [/living/, ["AMERICAN_LIVING_ROOM", "GRANDMILLENNIAL", "MODERN_ORGANIC"]],
  [/dining/, ["EUROPEAN_DINING_ROOM"]],
  [/bath|powder/, ["POWDER_ROOM"]],
  [/entry|hall|foyer/, ["HERITAGE_ENTRYWAY"]],
  [/office|study/, ["HOME_OFFICE"]],
  [/kitchen/, ["COTTAGE_KITCHEN"]],
];

const STYLE_SCENES: Record<StyleProfile, SceneKey[]> = {
  LIGHT_BOTANICAL: ["AMERICAN_LIVING_ROOM", "MODERN_ORGANIC", "READING_NOOK", "POWDER_ROOM"],
  DARK_BOTANICAL: ["VICTORIAN_SITTING_ROOM", "EUROPEAN_DINING_ROOM", "POWDER_ROOM", "BOUTIQUE_HOTEL"],
  VINTAGE_FLORAL: ["ENGLISH_COUNTRY_BEDROOM", "GRANDMILLENNIAL", "COTTAGE_KITCHEN", "HERITAGE_ENTRYWAY"],
  JAPANESE_BOTANICAL: ["JAPANDI_BEDROOM", "MODERN_ORGANIC", "READING_NOOK"],
  FOREST_MURAL: ["AMERICAN_LIVING_ROOM", "MODERN_ORGANIC", "HOME_OFFICE"],
  NURSERY: ["NURSERY", "READING_NOOK"],
  NEUTRAL: ["AMERICAN_LIVING_ROOM", "ENGLISH_COUNTRY_BEDROOM", "HOME_OFFICE"],
};

export interface SceneSuggestion {
  scene: SceneKey;
  reason: string;
}

/** Ürüne uygun 3–5 sahne; her zaman bir yakın çekim (close-up) içerir. */
export function suggestScenes(p: SceneProductInfo, max = 5): SceneSuggestion[] {
  const t = text(p);
  const style = detectStyleProfile(p);
  const out: SceneSuggestion[] = [];
  const add = (scene: SceneKey, reason: string) => {
    if (!out.some((s) => s.scene === scene)) out.push({ scene, reason });
  };
  for (const [re, scenes] of ROOM_HINTS) if (re.test(t)) for (const s of scenes) add(s, "Hedef oda / anahtar kelime ile eşleşiyor");
  for (const s of STYLE_SCENES[style]) add(s, `${STYLE_PROFILES[style].label} stiline uygun`);
  const picked = out.slice(0, max - 1);
  picked.push({ scene: "ARCHITECTURAL_CLOSE_UP", reason: "Desen detayı ve ölçek için yakın çekim" });
  return picked;
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Ürün + sahneye göre farklı stil öğesi kombinasyonu (aynı koltuk/vazo tekrarını azaltır). */
export function stylingFor(productId: string, scene: SceneKey, style: StyleProfile, count = 3): string[] {
  const items = [...STYLE_PROFILES[style].items];
  let h = hash(`${productId}:${scene}`);
  const picked: string[] = [];
  while (picked.length < Math.min(count, items.length)) {
    const i = h % items.length;
    picked.push(items.splice(i, 1)[0]);
    h = Math.floor(h / 7) + 13;
  }
  return picked;
}

export interface RoomPromptInput {
  productId: string;
  productType: ProductType;
  scene: SceneKey;
  style: StyleProfile;
  format: "LANDSCAPE_4_3" | "SQUARE_1_1" | "PORTRAIT_2_3";
}

export interface RoomPrompt {
  prompt: string;
  negativePrompt: string;
  styling: string[];
  notes: string[];
}

/**
 * Aşama 1: yalnızca boş duvarlı fotogerçekçi oda. Prompt, deseni veya
 * duvar kâğıdını tarif etmez; desen Aşama 2'de deterministik yerleştirilir.
 */
export function generateRoomPrompt(i: RoomPromptInput): RoomPrompt {
  const scene = SCENES.find((s) => s.key === i.scene)!;
  const styling = stylingFor(i.productId, i.scene, i.style);
  const mural = i.productType === "WALLPAPER_MURAL";
  const closeUp = i.scene === "ARCHITECTURAL_CLOSE_UP";
  const aspect = i.format === "SQUARE_1_1" ? "square 1:1" : i.format === "PORTRAIT_2_3" ? "portrait 2:3" : "landscape 4:3";
  const prompt = [
    `Photorealistic interior photograph of a ${scene.label.toLowerCase()} in a lived-in American home.`,
    `The ${scene.feature} is completely blank: a flat, smooth, evenly painted matte warm-white wall with no wallpaper, no pattern, no artwork, no shelves, no mirrors and no wall decor.`,
    closeUp
      ? "Close, straight-on view of the blank wall section with baseboard and a little trim visible; the blank wall fills most of the frame."
      : `Straight-on, eye-level view with controlled perspective; the blank wall fills about ${mural ? "70–75" : "60–75"}% of the frame and its four corners are clearly visible or cleanly cut by the frame.`,
    mural ? "Keep the wall unobstructed: furniture stays low and below the lower quarter of the wall." : "Furniture is simple and low, kept in the lower third so the wall stays the focus.",
    `Styling: ${styling.join(", ")}.`,
    "Natural soft side daylight from a window out of frame, gentle realistic shadows, no harsh dark areas.",
    "Shot on a 35–50mm lens, minimal wide-angle distortion, vertical lines kept vertical.",
    `Realistic, not a luxury showroom. ${aspect} composition. No text, no logo, no watermark.`,
  ].join(" ");
  const negativePrompt = [
    "wallpaper",
    "pattern on the wall",
    "mural",
    "wall art",
    "framed pictures",
    "shelves on the feature wall",
    "text",
    "logo",
    "watermark",
    "fisheye",
    "extreme wide angle",
    "tilted verticals",
    "cluttered decor",
    "dark moody shadows",
    "people",
  ].join(", ");
  return {
    prompt,
    negativePrompt,
    styling,
    notes: [
      "Bu prompt yalnızca boş oda üretir. Desen, oda görseline sonradan ve değiştirilmeden yerleştirilir (Aşama 2).",
      "Üretilen oda görseli bir AI görselidir; gerçek kurulum fotoğrafı olarak sunulamaz.",
      i.format === "SQUARE_1_1"
        ? "Kare formatta ana motifin görünür kaldığını ayrıca kontrol edin."
        : i.format === "PORTRAIT_2_3"
          ? "Pinterest için dikey oda: duvar kadrajın büyük kısmını kaplamalı, motif küçük önizlemede seçilebilmeli (1000×1500)."
          : "Varsayılan galeri çıktısı 3200×2400 (4:3).",
    ],
  };
}

export const MOCKUP_ROLES = ["HERO", "WIDE", "SECONDARY", "CLOSE_UP", "PINTEREST"] as const;
export type MockupRole = (typeof MOCKUP_ROLES)[number];
export const MOCKUP_ROLE_LABELS: Record<MockupRole, string> = {
  HERO: "Hero (ilk görsel)",
  WIDE: "Geniş oda",
  SECONDARY: "İkincil oda",
  CLOSE_UP: "Yakın çekim",
  PINTEREST: "Pinterest",
};

export const MOCKUP_FORMATS = {
  LANDSCAPE_4_3: { label: "4:3 yatay (3200×2400)", width: 3200, height: 2400 },
  SQUARE_1_1: { label: "1:1 kare (2000×2000)", width: 2000, height: 2000 },
  PORTRAIT_2_3: { label: "2:3 dikey Pinterest (1000×1500)", width: 1000, height: 1500 },
} as const;
export type MockupFormat = keyof typeof MOCKUP_FORMATS;
