import { describe, expect, it } from "vitest";
import { buildOpenAiBody, resolveProviders, runTextChain, type FetchLike } from "@/lib/ai/providers";
import { composeImageListingPrompt, FULL_LISTING_ID, groupImageListingCommands, IMAGE_LISTING_COMMAND_IDS, imageListingInputs, sizeTextOf, parseImageDataUrl, parseSizeList } from "@/lib/domain/figure-image-listing";
import { composeFigureCommandPrompt, playbookForShop, playbookVersion } from "@/lib/domain/figure-playbook";

const KEYS = { GEMINI_API_KEY: "g-key", GROQ_API_KEY: "q-key" };
const PNG_1PX = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const empty = { model: null, character: null, franchise: null, designer: null, section: null, finishes: [] as ("Unpainted" | "Painted")[], sizes: null, notes: null };

describe("görselden ilan: boy listesi", () => {
  it("inç ve cm çözer, malzemeyi 40 cm eşiğine göre seçer; birimsiz boy bilinmiyor kalır", () => {
    const md = playbookForShop("MinorDeitiesUS");
    const s = parseSizeList("6 in; 40 cm, 16\", 12", md);
    expect(s[0]).toMatchObject({ height_in: 6, height_cm: 15.24, height_cm_source: "converted_from_inches", material: "Resin" });
    expect(s[1]).toMatchObject({ height_cm: 40, height_cm_source: "supplied", material: "Resin" });
    expect(s[2]).toMatchObject({ height_cm: 40.64, material: "PLA" });
    expect(s[3]).toMatchObject({ label: "12", height_in: null, height_cm: null, material: null });
    expect(parseSizeList("  ")).toEqual([]);
  });
});

describe("görselden ilan: komut girdileri", () => {
  it("yalnız girilen bilgiyi kullanır, bilinmeyen alan null; görseller dosya adıyla listelenir", () => {
    const md = playbookForShop("MinorDeitiesUS");
    const inputs = imageListingInputs({ ...empty, model: " Orin ", finishes: ["Painted"], sizes: "8 in" }, [{ name: "front.jpg", width: 1200, height: 1600 }], md);
    const product = inputs.product as Record<string, unknown>;
    expect(product.model).toBe("Orin");
    expect(product.designer).toBeNull();
    expect(product.part_count).toBeNull();
    expect(product.source).toBe("images_only");
    expect(inputs.images).toEqual([{ file: "front.jpg", order: 1, width_px: 1200, height_px: 1600, attached: true }]);
  });

  it("görsel kabul eden komutlar kural setinde vardır ve prompt verisi ürün kartını taşır", () => {
    const md = playbookForShop("MinorDeitiesUS");
    const ids = playbookVersion(md.version).commands.map((c) => c.id);
    for (const id of IMAGE_LISTING_COMMAND_IDS) expect(ids).toContain(id);
    const p = composeFigureCommandPrompt("short", { inputs: imageListingInputs({ ...empty, character: "Orin" }, [{ name: "a.png", width: null, height: null }], md) }, md);
    expect(p.user).toContain("KISA İLAN");
    expect(p.user).toContain('"character": "Orin"');
    expect(p.user).toContain('"file": "a.png"');
  });
});

describe("görselden ilan: görsel verisi", () => {
  it("JPEG/PNG/WebP data URL kabul eder; başka tür ve bozuk veri reddedilir", () => {
    const ok = parseImageDataUrl(PNG_1PX);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.image.mediaType).toBe("image/png");
    expect(parseImageDataUrl("data:image/gif;base64,R0lGOD").ok).toBe(false);
    expect(parseImageDataUrl("https://example.com/a.jpg").ok).toBe(false);
  });

  it("OpenAI uyumlu gövdeye görsel image_url parçası olarak eklenir", () => {
    const { ready } = resolveProviders(["gemini"], KEYS);
    const body = buildOpenAiBody(ready[0], { system: "s", user: "u", maxTokens: 10, images: [{ mediaType: "image/png", data: "AAA=" }] });
    expect(body.messages[1].content).toEqual([
      { type: "text", text: "u" },
      { type: "image_url", image_url: { url: "data:image/png;base64,AAA=" } },
    ]);
    const plain = buildOpenAiBody(ready[0], { system: "s", user: "u", maxTokens: 10 });
    expect(plain.messages[1].content).toBe("u");
  });

  it("görselli istekte görsel desteklemeyen sağlayıcı atlanır", async () => {
    const { ready } = resolveProviders(["groq", "gemini"], KEYS);
    const calls: string[] = [];
    const fetch: FetchLike = async (url) => {
      calls.push(url);
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "taslak" } }] }) };
    };
    const r = await runTextChain(ready, { system: "s", user: "u", maxTokens: 10, images: [{ mediaType: "image/jpeg", data: "AAA=" }] }, { fetch });
    expect(r.ok && r.provider).toBe("gemini");
    expect(calls).toHaveLength(1);
    expect(r.attempts[0]).toMatchObject({ provider: "groq", ok: false, error: "görsel girdiyi desteklemiyor" });
  });
});

describe("görselden ilan: tüm komutlar", () => {
  it("önerilen 5 komut önce, kalan komutlar ayrı grupta; toplam kural setinin tamamı", () => {
    const def = playbookVersion(playbookForShop("MinorDeitiesUS").version);
    const g = groupImageListingCommands(def.commands);
    expect(g.recommended.map((c) => c.id)).toEqual(["short", "listing", "extract", "alt", "gallery"]);
    expect(g.recommended.length + g.other.length).toBe(def.commands.length);
  });

  it("görsel bekleyen girdilere yüklenen görseller, metin girdilerine ek metin gider; boşsa null", () => {
    const md = playbookForShop("MinorDeitiesUS");
    const imgs = [{ name: "a.png", width: 10, height: 10 }];
    const golden = imageListingInputs(empty, imgs, md, ["physical_photo"]);
    expect(golden.physical_photo).toEqual([{ file: "a.png", order: 1, width_px: 10, height_px: 10, attached: true }]);
    const audit = imageListingInputs({ ...empty, extra: " Old title " }, imgs, md, ["listing", "source_date"]);
    expect(audit.listing).toBe("Old title");
    expect(imageListingInputs(empty, imgs, md, ["costs"]).costs).toBeNull();
    for (const c of playbookVersion(md.version).commands) {
      const p = composeFigureCommandPrompt(c.id, { inputs: imageListingInputs(empty, imgs, md, c.inputs) }, md);
      expect(p.user).toContain(`komut kimliği: ${c.id}`);
    }
  });
});

describe("görselden ilan: tam ilan, boy listesi, sürüm", () => {
  it("tam ilan YENİ İLAN komutunu tek seferde teslim yönergesiyle kullanır", () => {
    const md = playbookForShop("MinorDeitiesUS");
    const p = composeImageListingPrompt(FULL_LISTING_ID, empty, [{ name: "a.png", width: null, height: null }], md, ["product", "images", "evidence"]);
    expect(p.user).toContain("KOMUT 01 / YENİ İLAN");
    expect(p.user).toContain("TEK SEFERDE TAM İLAN");
    expect(p.user).not.toContain("Panel JSON modunda");
    expect(p.user).toContain("<<<VERI");
    expect(p.full.startsWith(p.system)).toBe(true);
    expect(composeImageListingPrompt("short", empty, [], md, ["product"]).user).not.toContain("TEK SEFERDE");
  });

  it("listeden seçilen boylar + serbest boylar birleşir; SFW/NSFW ürün kartına gider", () => {
    const md = playbookForShop("MinorDeitiesUS");
    expect(sizeTextOf({ sizes: " 45 cm ", sizeLabels: ["12 inch / 30.5 cm", "12 inch / 30.5 cm"] })).toBe("12 inch / 30.5 cm, 45 cm");
    expect(sizeTextOf({ sizes: null, sizeLabels: [] })).toBeNull();
    const product = imageListingInputs({ ...empty, sizeLabels: ["12 inch / 30.5 cm", "21 inch / 53.3 cm"], editions: ["SFW", "NSFW"] }, [], md).product as Record<string, unknown>;
    expect(product.editions).toEqual(["SFW", "NSFW"]);
    expect(product.sizes).toMatchObject([{ height_in: 12, material: "Resin" }, { height_in: 21, material: "PLA" }]);
  });
});
