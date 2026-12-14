import { describe, expect, it } from "vitest";
import { defaultInstructions, LEGACY_WALLPAPER_LISTING_INSTRUCTIONS_V1, resolveInstructions } from "@/lib/domain/ai-prompts";
import {
  composeAllWallpaperPrompts,
  composeWallpaperCommandPrompt,
  fillPlaceholders,
  LATEST_WALLPAPER_PLAYBOOK,
  placeholderValues,
  selectableWallpaperCommands,
  wallpaperPlaybook,
  type WallpaperPromptFacts,
} from "@/lib/domain/wallpaper-playbook";

const facts: WallpaperPromptFacts = {
  name: "Moon Moths & Bracken",
  sku: "VF-0007",
  productType: "SEAMLESS_WALLPAPER",
  repeatType: "STRAIGHT",
  repeatWidthIn: 24,
  repeatHeightIn: 36,
  primaryKeyword: "dark botanical wallpaper",
  designStyle: "moody botanical",
  targetRoom: "living room",
  motifs: ["moon moths", "bracken fern"],
  paletteNames: ["forest green", "warm ivory"],
  background: "blackened forest",
  physicalScale: null,
  designVersion: 2,
  sourceFile: "moon-moths-ORIGINAL.png",
  sizes: [{ label: "24 in x 9 ft", verified: true }],
  materials: [{ name: "Peel & Stick", verified: false }],
  hasSample: true,
  listing: null,
};

describe("duvar kâğıdı kural seti vf-gemini-1.0", () => {
  it("24 prompt; 15 yalnız eğitim örneği, komut seçicide 23", () => {
    expect(LATEST_WALLPAPER_PLAYBOOK).toBe("vf-gemini-1.0");
    const def = wallpaperPlaybook(null);
    expect(def.commands).toHaveLength(24);
    expect(def.commands.find((c) => c.no === "15")?.referenceOnly).toBe(true);
    expect(selectableWallpaperCommands(null)).toHaveLength(23);
    expect(selectableWallpaperCommands(null).map((c) => c.id)).not.toContain("v42_example");
    expect(def.systemMessage).toMatch(/^Rol ve dil/);
    expect(def.systemMessage).toMatch(/Art Inspired by Nature After Dark/);
    expect(wallpaperPlaybook("vf-legacy").commands).toHaveLength(0);
    expect(wallpaperPlaybook("yok").version).toBe("vf-gemini-1.0");
  });

  it("yer tutucular ürün verisinden dolar, bilinmeyen kalır", () => {
    const v = placeholderValues(facts);
    expect(v["SEAMLESS / MURAL"]).toBe("SEAMLESS");
    expect(v["physical repeat width × height"]).toBe("24 in × 36 in");
    expect(placeholderValues({ ...facts, productType: "WALLPAPER_MURAL", repeatType: "NONE" })["SEAMLESS / MURAL"]).toBe("MURAL");
    const r = fillPlaceholders("Use [source filename and version] on [room filename] at [physical repeat width × height].", v);
    expect(r.text).toBe("Use moon-moths-ORIGINAL.png (v2) on [room filename] at 24 in × 36 in.");
    expect(r.unfilled).toEqual(["room filename"]);
  });

  it("prompt: ana talimat + doldurulmuş komut + veri bloğu", () => {
    const p = composeWallpaperCommandPrompt("etsy_research", facts);
    expect(p.system).toMatch(/Vesper Fern Art Co\./);
    expect(p.user).toMatch(/ABD’de moody botanical için SEAMLESS fiziksel/);
    expect(p.user).toMatch(/<<<VERI[\s\S]*"kind": "SEAMLESS"[\s\S]*VERI>>>/);
    expect(p.unfilled).toEqual([]);
    expect(composeWallpaperCommandPrompt("mockup_fix", facts).unfilled).toEqual(["Kaçıncı görsel", "belirli sorun"]);
    expect(() => composeWallpaperCommandPrompt("v42_example", facts)).not.toThrow();
    expect(() => composeWallpaperCommandPrompt("listing", facts, "vf-legacy")).toThrow();
    expect(composeAllWallpaperPrompts(facts)).toHaveLength(23);
    expect(composeAllWallpaperPrompts(facts, "vf-legacy")).toHaveLength(0);
  });

  it("AI ilan talimatı: yeni varsayılan, vf-legacy seçilince eski talimat", () => {
    expect(defaultInstructions("WALLPAPER_POD")).toMatch(/Vesper Fern Art Co\./);
    expect(defaultInstructions("WALLPAPER_POD", "LISTING", "vf-legacy")).toBe(LEGACY_WALLPAPER_LISTING_INSTRUCTIONS_V1);
    expect(resolveInstructions(null, "WALLPAPER_POD", "LISTING", "vf-legacy")).toBe(LEGACY_WALLPAPER_LISTING_INSTRUCTIONS_V1);
    expect(defaultInstructions("FIGURE_3D", "LISTING", "vf-legacy")).not.toBe(LEGACY_WALLPAPER_LISTING_INSTRUCTIONS_V1);
  });
});
