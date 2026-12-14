import { describe, expect, it } from "vitest";
import {
  checkPlaybookTags,
  checkPlaybookTitle,
  composeFigureCommandPrompt,
  customerCopy,
  FIGURE_COMMANDS,
  FIGURE_PLAYBOOK_VERSION,
  figurePromptInputs,
  isExcludedFromRelisting,
  keywordPriority,
  keywordRatio,
  matchSection,
  materialForHeightCm,
  MINOR_DEITIES_PROFILE,
  playbookForShop,
  priceFloor,
} from "@/lib/domain/figure-playbook";

const MINA_TAGS = [
  "mina ha figure",
  "deadlock figure",
  "gothic vampire",
  "red umbrella figure",
  "vampire collectible",
  "gothic fashion art",
  "dark fantasy decor",
  "video game figure",
  "3d printed statue",
  "hand painted figure",
  "unpainted figure",
  "gothic figurine",
  "collector shelf art",
];

describe("figür kural seti panel-1.0", () => {
  it("22 komut, benzersiz kimlikler, prompts.json kimlikleri", () => {
    expect(FIGURE_PLAYBOOK_VERSION).toBe("panel-1.0");
    expect(FIGURE_COMMANDS).toHaveLength(22);
    const ids = FIGURE_COMMANDS.map((c) => c.id);
    expect(new Set(ids).size).toBe(22);
    expect(ids[0]).toBe("listing");
    expect(ids.at(-1)).toBe("qa");
    expect(ids).toEqual(expect.arrayContaining(["extract", "title", "tagset", "variations", "golden", "rights", "pricing"]));
  });

  it("MinorDeitiesUS profili: 12 bölüm, yeniden listeleme dışı ilan, diğer mağazalar genel", () => {
    expect(MINOR_DEITIES_PROFILE.shopId).toBe("67300395");
    expect(MINOR_DEITIES_PROFILE.sections).toHaveLength(12);
    expect(playbookForShop("MinorDeitiesUS").sections).toHaveLength(12);
    expect(playbookForShop("Başka Figür Atölyesi").sections).toHaveLength(0);
    expect(matchSection(MINOR_DEITIES_PROFILE, "mythology and history")?.id).toBe("61713235");
    expect(matchSection(MINOR_DEITIES_PROFILE, "61698570")?.name).toBe("Custom Orders");
    expect(isExcludedFromRelisting(MINOR_DEITIES_PROFILE, "4559701635")).toBe(true);
    expect(isExcludedFromRelisting(playbookForShop("Other"), "4559701635")).toBe(false);
  });

  it("40 cm sınırı: 40,00 Resin, 40,01 PLA, bilinmeyen null", () => {
    expect(materialForHeightCm(40)).toBe("Resin");
    expect(materialForHeightCm(40.01)).toBe("PLA");
    expect(materialForHeightCm(16 * 2.54)).toBe("PLA");
    expect(materialForHeightCm(null)).toBeNull();
    expect(materialForHeightCm(0)).toBeNull();
  });

  it("başlık: Mina örneği geçerli, iki bitiş ifadesi engellenir, hedef dışı uyarı", () => {
    const mina = checkPlaybookTitle("Mina Figure, Gothic Vampire with Red Umbrella, Video Game Collectible Sculpture");
    expect(mina.chars).toBe(79);
    expect(mina.problems).toEqual([]);
    expect(mina.warnings).toEqual([]);
    expect(checkPlaybookTitle("Apollo Figure, Greek God Statue, Painted or Unpainted").problems.join(" ")).toMatch(/Painted or Unpainted/);
    expect(checkPlaybookTitle("x".repeat(141)).problems.length).toBeGreaterThan(0);
    expect(checkPlaybookTitle("Apollo Figure").warnings.length).toBeGreaterThan(0);
  });

  it("etiketler: tam 13, benzersiz, 20 karakter sınırı", () => {
    expect(checkPlaybookTags(MINA_TAGS).valid).toBe(true);
    expect(checkPlaybookTags(MINA_TAGS.slice(0, 12)).valid).toBe(false);
    expect(checkPlaybookTags([...MINA_TAGS.slice(0, 12), "a".repeat(21)]).valid).toBe(false);
    expect(checkPlaybookTags([...MINA_TAGS.slice(0, 12), "mina ha figure"]).problems.join(" ")).toMatch(/tekrar/);
    expect(checkPlaybookTags([...MINA_TAGS.slice(0, 12), "it's 3-d"]).valid).toBe(true);
    expect(checkPlaybookTags([...MINA_TAGS.slice(0, 12), "bad, tag"]).valid).toBe(false);
  });

  it("müşteriye kopyala: yalnız seçili başlık, açıklama ve 13 etiket", () => {
    const r = customerCopy({
      titles: { primary: "Mina Figure, Gothic Vampire with Red Umbrella, Video Game Collectible Sculpture", alternative: "Gothic Vampire Statue ALT", selected: "primary" },
      description: "Mina stands under a red umbrella.",
      tags: MINA_TAGS,
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.text).not.toContain("ALT");
      expect(r.text.split("\n").at(-1)).toBe(MINA_TAGS.join(", "));
    }
    const bad = customerCopy({ titles: { primary: "Mina Figure, Gothic Vampire", alternative: null, selected: "primary" }, description: "x", tags: MINA_TAGS.slice(0, 5) });
    expect(bad.ok).toBe(false);
  });

  it("anahtar kelime oranı ve öncelik puanı: eksik veride null", () => {
    expect(keywordRatio(1000, 50)).toBe(20);
    expect(keywordRatio(1000, 0)).toBeNull();
    expect(keywordRatio(null, 10)).toBeNull();
    expect(keywordPriority({ relevance: 1, intent: 1, volume: 1, opportunity: 1, trend: 1, freshness: 1 })).toBe(100);
    expect(keywordPriority({ relevance: 1, intent: 1, volume: null, opportunity: 1, trend: 1, freshness: 1 })).toBeNull();
    expect(keywordPriority({ relevance: 2, intent: 1, volume: 1, opportunity: 1, trend: 1, freshness: 1 })).toBeNull();
  });

  it("fiyat alt sınırı C/(1−r−m), girdiler tam ve payda pozitifken", () => {
    expect(priceFloor(50, 0.2, 0.3)).toBe(100);
    expect(priceFloor(50, 0.6, 0.4)).toBeNull();
    expect(priceFloor(null, 0.2, 0.3)).toBeNull();
  });

  it("prompt: sistem + yalnız seçili komut + işaretli veri bloğu", () => {
    const inputs = figurePromptInputs(
      {
        product: { name: "Mina Ha", designStyle: "gothic vampire" },
        spec: { characterName: "Mina", franchise: "Deadlock", shopSection: "Gaming Figures", designerName: null, partCount: null, requiresAssembly: null },
        sizes: [
          { label: '6"', heightIn: 6 },
          { label: '16"', heightIn: 16 },
        ],
        finishes: ["UNPAINTED", "PAINTED"],
        priceRows: [{ finish: "UNPAINTED", sizeLabel: '6"', heightIn: 6, price: null, currency: "USD" }],
        listing: null,
      },
      MINOR_DEITIES_PROFILE,
    );
    const p = composeFigureCommandPrompt("title", { inputs }, MINOR_DEITIES_PROFILE);
    expect(p.system).toMatch(/MinorDeitiesUS mağazasının/);
    expect(p.system).toMatch(/"shop_id":"67300395"/);
    expect(p.user).toMatch(/KOMUT 03 \/ BAŞLIK/);
    expect(p.user).not.toMatch(/KOMUT 04/);
    expect(p.user).toMatch(/<<<VERI[\s\S]*"section_id": "61713219"[\s\S]*VERI>>>/);
    // title komutunun girdileri: product, evidence, exclusions — fiyat satırı gönderilmez.
    expect(p.user).not.toMatch(/price_rows/);
    const prod = inputs.product as { sizes: { material: string | null }[]; designer: string | null };
    expect(prod.sizes.map((s) => s.material)).toEqual(["Resin", "PLA"]);
    expect(prod.designer).toBeNull();
    expect(composeFigureCommandPrompt("listing", { inputs }).user).toMatch(/output_template|"titles"/);
    expect(() => composeFigureCommandPrompt("nope", { inputs })).toThrow();
  });
});
