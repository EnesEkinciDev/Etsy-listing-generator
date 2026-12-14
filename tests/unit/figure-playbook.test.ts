import { describe, expect, it } from "vitest";
import {
  checkAltText,
  checkPersonalizationText,
  checkPlaybookTags,
  figureCommand,
  LATEST_FIGURE_PLAYBOOK,
  playbookVersion,
  checkPlaybookTitle,
  composeFigureCommandPrompt,
  customerCopy,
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
  it("sürümler: panel-1.0 22 komut, panel-2.0 KISA İLAN + 30 komut; varsayılan en güncel", () => {
    expect(FIGURE_PLAYBOOK_VERSION).toBe("panel-2.0");
    expect(LATEST_FIGURE_PLAYBOOK).toBe("panel-2.0");
    const v1 = playbookVersion("panel-1.0");
    expect(v1.commands).toHaveLength(22);
    expect(v1.commands[0].id).toBe("listing");
    expect(v1.commands.at(-1)?.id).toBe("qa");
    const v2 = playbookVersion(null);
    expect(v2.version).toBe("panel-2.0");
    expect(v2.commands).toHaveLength(31);
    expect(v2.commands[0].id).toBe("short");
    const ids = v2.commands.map((c) => c.id);
    expect(new Set(ids).size).toBe(31);
    expect(ids.slice(-8)).toEqual(["place", "paint", "silver", "banner", "person", "pet", "big_head", "brief"]);
    expect(playbookVersion("bilinmeyen").version).toBe("panel-2.0");
    // panel-2.0 değişiklikleri
    expect(v2.systemMessage).toMatch(/^KULLANIM/);
    expect(v2.systemMessage).toMatch(/ÖZEL SİPARİŞ/);
    expect(v2.systemMessage).toMatch(/MAĞAZA BÖLÜMLERİ/);
    expect(v2.systemMessage).toMatch(/250 karakterlik çalışma sınırı/);
    expect(v1.systemMessage).not.toMatch(/KULLANIM/);
    expect(figureCommand("custom_copy", "panel-2.0")?.text).toMatch(/120 karakter/);
    expect(figureCommand("video", "panel-2.0")?.text).toMatch(/8–15 saniye/);
    expect(figureCommand("place", "panel-1.0")).toBeNull();
    // Orin örneği sistem mesajına girmez
    expect(v2.systemMessage).not.toMatch(/Orin/);
  });

  it("panel-2.0: alt metin 250, kişiselleştirme 120 karakter; panel-1.0 alt metin 500", () => {
    const p2 = playbookForShop("MinorDeitiesUS");
    const p1 = playbookForShop("MinorDeitiesUS", "panel-1.0");
    expect(p2.altMaxChars).toBe(250);
    expect(p1.altMaxChars).toBe(500);
    expect(p1.sections).toHaveLength(12);
    expect(checkAltText("x".repeat(251), p2).problems.length).toBe(1);
    expect(checkAltText("x".repeat(251), p1).problems.length).toBe(0);
    for (const t of playbookVersion("panel-2.0").personalizationTexts) {
      expect([...t.text].length).toBe(t.chars);
      expect(checkPersonalizationText(t.text, p2).valid).toBe(true);
    }
    expect(checkPersonalizationText("x".repeat(121), p2).valid).toBe(false);
  });

  it("Orin örneği kurallara uyar (başlıklar, 13 etiket, alt metinler)", () => {
    const ex = playbookVersion("panel-2.0").example!;
    const p2 = playbookForShop("MinorDeitiesUS");
    expect(checkPlaybookTitle(ex.primary_title, p2).problems).toEqual([]);
    expect(checkPlaybookTitle(ex.alternative_title, p2).problems).toEqual([]);
    expect(checkPlaybookTags(ex.tags, p2).valid).toBe(true);
    expect(ex.alt_texts).toHaveLength(10);
    for (const a of ex.alt_texts) expect(checkAltText(a, p2).problems).toEqual([]);
    expect(ex.description).toMatch(/No digital STL file is included/);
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
    expect(p.system).toMatch(/panel-2\.0/);
    expect(composeFigureCommandPrompt("title", { inputs }, playbookForShop("MinorDeitiesUS", "panel-1.0")).system).not.toMatch(/KULLANIM/);
    expect(composeFigureCommandPrompt("short", { inputs }, MINOR_DEITIES_PROFILE).user).toMatch(/KOMUT 00 \/ KISA İLAN/);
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
