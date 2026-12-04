import { describe, expect, it } from "vitest";
import { briefFromProduct, findCopyRisks, generateDesignPrompt, validateBrief } from "@/lib/domain/prompt-engine";
import type { ProductBrief } from "@/lib/domain/research";

const seamless = (over: Partial<ProductBrief> = {}): ProductBrief =>
  briefFromProduct(
    { name: "Midnight Peony", sku: "VF-0001", productType: "SEAMLESS_WALLPAPER", designVersion: 1, primaryKeyword: "dark floral wallpaper", targetRoom: "bedroom", designStyle: "dark English country", repeatType: "HALF_DROP", repeatWidthIn: 24, repeatHeightIn: 36 },
    { motifs: ["open peonies with ruffled petals", "trailing ivy"], palette: [{ name: "Ink Black", hex: "#1E1D1B" }, { name: null, hex: "#C9A3A0" }], physicalScale: "main bloom about 9 in wide", ...over },
  );

describe("Tasarım prompt motoru", () => {
  it("seamless prompt: düz 2D, iki yönlü kesintisiz tekrar, ürüne özel ölçü ve renk kodları", () => {
    const out = generateDesignPrompt(seamless());
    expect(out.prompt).toMatch(/flat 2D/);
    expect(out.prompt).toMatch(/seamless both horizontally and vertically/);
    expect(out.prompt).toMatch(/half-drop/);
    expect(out.prompt).toMatch(/24 × 36 in/);
    expect(out.prompt).toMatch(/Ink Black #1E1D1B/);
    expect(out.prompt).toMatch(/No room, no furniture, no perspective, no product mockup, no text, no frame, no watermark/);
    expect(out.negativePrompt).toMatch(/watermark/);
    expect(out.negativePrompt).toMatch(/visible seams/);
    expect(out.assumptions).toEqual([]);
  });

  it("deterministiktir (aynı brief → aynı prompt)", () => {
    expect(generateDesignPrompt(seamless())).toEqual(generateDesignPrompt(seamless()));
  });

  it("ölçü yoksa çalışma hedefi 28×42'yi varsayım olarak işaretler", () => {
    const out = generateDesignPrompt(seamless({ repeatWidthIn: null, repeatHeightIn: null, repeatType: null }));
    expect(out.prompt).toMatch(/28 × 42 in/);
    expect(out.assumptions.join(" ")).toMatch(/çalışma hedefi/);
    expect(out.assumptions.join(" ")).toMatch(/straight repeat/);
  });

  it("mural prompt tekrar/tiling içermez, esnetmeyi yasaklar ve güvenli alan tanımlar", () => {
    const b = briefFromProduct(
      { name: "Misty Forest", sku: "VF-0002", productType: "WALLPAPER_MURAL", designVersion: 1, primaryKeyword: null, targetRoom: null, designStyle: null, repeatType: "STRAIGHT", repeatWidthIn: 28, repeatHeightIn: 42 },
      { motifs: ["misty pine forest"], palette: [{ name: "Fog", hex: "#D9DCD6" }], muralWidthIn: 144, muralHeightIn: 96 },
    );
    expect(b.repeatType).toBe("NONE");
    const out = generateDesignPrompt(b);
    expect(out.prompt).toMatch(/non-repeating/);
    expect(out.prompt).toMatch(/Do not stretch/);
    expect(out.prompt).toMatch(/safe area/);
    expect(out.prompt).not.toMatch(/seamless both/);
    expect(out.negativePrompt).toMatch(/tiled/);
  });

  it("mural ürüne tekrar tipi verilirse hata", () => {
    const issues = validateBrief({ ...seamless(), productType: "WALLPAPER_MURAL", repeatType: "STRAIGHT" });
    expect(issues.some((i) => i.field === "repeatType" && i.severity === "error")).toBe(true);
  });

  it("motif/palet eksikliği ve geçersiz renk kodu hatadır", () => {
    const issues = validateBrief(seamless({ motifs: [], palette: [{ name: null, hex: "#12" }] }));
    expect(issues.filter((i) => i.severity === "error").map((i) => i.field)).toEqual(expect.arrayContaining(["motifs", "palette"]));
  });

  it("rakip adı veya kopyalama ifadesi engellenir", () => {
    expect(findCopyRisks("peonies in the style of RoomBloomArt", ["RoomBloomArt"])).toEqual(["in the style of", "RoomBloomArt"]);
    const issues = validateBrief(seamless({ composition: "exactly like the RoomBloomArt bestseller" }), ["RoomBloomArt"]);
    expect(issues.some((i) => i.field === "form" && i.severity === "error")).toBe(true);
  });

  it("half-wall oranı ürüne özel prompt'a girer", () => {
    const out = generateDesignPrompt({ ...seamless(), productType: "HALF_WALL", upperSectionPct: 55, dividerDescription: "a single thin gold line" });
    expect(out.prompt).toMatch(/upper section 55%/);
    expect(out.prompt).toMatch(/lower patterned section 45%/);
  });
});
