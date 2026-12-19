import { describe, expect, it } from "vitest";
import { composeWallpaperCommandPrompt } from "@/lib/domain/wallpaper-playbook";
import { composeQuickWallpaperPrompt, sizesForKind, wallpaperCatalogOf, EMPTY_QUICK_WALLPAPER, groupedWallpaperCommands, WALLPAPER_FULL_LISTING_ID, QUICK_WALLPAPER_COMMAND_IDS, quickWallpaperCommands, quickWallpaperFacts } from "@/lib/domain/wallpaper-quick-listing";

describe("hızlı duvar kâğıdı ilanı", () => {
  it("ilan promptları güncel kural setinde vardır; önceki düzende prompt yok", () => {
    const ids = quickWallpaperCommands("vf-gemini-1.0").map((c) => c.id);
    expect([...ids].sort()).toEqual([...QUICK_WALLPAPER_COMMAND_IDS].sort());
    expect(ids).toHaveLength(QUICK_WALLPAPER_COMMAND_IDS.length);
    expect(quickWallpaperCommands("vf-legacy")).toEqual([]);
  });

  it("seçicide 23 promptun hepsi var (eğitim örneği 15 hariç), ilan promptları önce", () => {
    const g = groupedWallpaperCommands("vf-gemini-1.0");
    expect(g.recommended).toHaveLength(6);
    expect(g.recommended.length + g.other.length).toBe(23);
    expect([...g.recommended, ...g.other].some((c) => c.id === "v42_example")).toBe(false);
    for (const c of [...g.recommended, ...g.other]) expect(() => composeWallpaperCommandPrompt(c.id, quickWallpaperFacts(EMPTY_QUICK_WALLPAPER, []), "vf-gemini-1.0")).not.toThrow();
  });

  it("boş formda bilinmeyenler null kalır; tür SEAMLESS varsayılmaz, numune bilgisi null", () => {
    const f = quickWallpaperFacts(EMPTY_QUICK_WALLPAPER, []);
    const p = composeWallpaperCommandPrompt("full_package", f, "vf-gemini-1.0");
    expect(p.user).toContain('"kind": null');
    expect(p.user).toContain('"sample_offered": null');
    expect(p.user).toContain('"sku": null');
    expect(p.user).toContain('"source": "images_only"');
    expect(p.unfilled).toEqual(expect.arrayContaining(["SEAMLESS / MURAL", "tema"]));
  });

  it("girilen bilgi ürün kartına geçer; ölçü ve malzeme doğrulanmamış gider, mural tekrar ölçüsü taşımaz", () => {
    const f = quickWallpaperFacts(
      { ...EMPTY_QUICK_WALLPAPER, name: " Midnight Fern ", kind: "SEAMLESS", style: "moody botanical", motifs: "fern, moth", repeatWidthIn: 24, repeatHeightIn: 24, sizes: "24 in x 108 in", materials: "Peel and stick" },
      [{ name: "fern.png", width: 2000, height: 2000 }],
    );
    const p = composeWallpaperCommandPrompt("full_package", f, "vf-gemini-1.0");
    expect(p.user).toContain('"name": "Midnight Fern"');
    expect(p.user).toContain('"kind": "SEAMLESS"');
    expect(p.user).toContain('"status": "bekleyen"');
    expect(p.user).toContain('"file": "fern.png"');
    expect(p.unfilled).not.toContain("tema");
    expect(p.user).toContain("moody botanical");
    const mural = quickWallpaperFacts({ ...EMPTY_QUICK_WALLPAPER, kind: "MURAL", repeatWidthIn: 24, repeatHeightIn: 24 }, []);
    expect(mural.repeatWidthIn).toBeNull();
    expect(mural.repeatType).toBe("NONE");
  });

  it("var olan ilan girildiğinde etiket düzenleme promptuna gider", () => {
    const f = quickWallpaperFacts({ ...EMPTY_QUICK_WALLPAPER, currentTitle: "Fern Wallpaper", currentTags: "fern wallpaper, dark botanical" }, []);
    expect(f.listing).toEqual({ title: "Fern Wallpaper", tags: ["fern wallpaper", "dark botanical"], description: "" });
    expect(quickWallpaperFacts(EMPTY_QUICK_WALLPAPER, []).listing).toBeNull();
  });

  it("tam ilan 20 İLAN + kontrol + tek seferde teslim yönergesi", () => {
    const p = composeQuickWallpaperPrompt(WALLPAPER_FULL_LISTING_ID, quickWallpaperFacts(EMPTY_QUICK_WALLPAPER, []), "vf-gemini-1.0");
    expect(p.user.startsWith("İLAN")).toBe(true);
    expect(p.user).toContain("TEK SEFERDE TAM İLAN");
    expect(p.user).toContain("GEÇTİ, HATA, DOĞRULANMADI");
  });

  it("katalogdan seçilen ölçü/malzeme kendi doğrulama durumuyla, serbest metin bekleyen olarak gider; figür boyları ve pasifler listede yok", () => {
    const catalog = wallpaperCatalogOf(
      [
        { label: "Sample 8.5 x 11 in", kind: "SAMPLE", widthIn: 8.5, heightIn: 11, verification: "VERIFIED", active: true },
        { label: "24 x 108 in panel", kind: "PANEL", widthIn: 24, heightIn: 108, verification: "VERIFIED", active: true },
        { label: "Old roll", kind: "ROLL", widthIn: 20, heightIn: 396, verification: "VERIFIED", active: false },
        { label: "12 inch / 30.5 cm", kind: "FIGURE_HEIGHT", widthIn: 12, heightIn: 12, verification: "VERIFIED", active: true },
      ],
      [
        { name: "Peel and stick", verification: "VERIFIED", active: true },
        { name: "Grasscloth", verification: "UNVERIFIED", active: true },
      ],
    );
    expect(catalog.sizes.map((x) => x.label)).toEqual(["24 x 108 in panel", "Sample 8.5 x 11 in"]);
    const f = quickWallpaperFacts({ ...EMPTY_QUICK_WALLPAPER, sizeLabels: ["Sample 8.5 x 11 in", "Not in catalog"], sizes: "30 x 108 in", materialLabels: ["Grasscloth", "Peel and stick"] }, [], catalog);
    expect(f.sizes).toEqual([
      { label: "Sample 8.5 x 11 in", verified: true },
      { label: "30 x 108 in", verified: false },
    ]);
    expect(f.materials).toEqual([
      { name: "Peel and stick", verified: true },
      { name: "Grasscloth", verified: false },
    ]);
  });

  it("seamless ve mural ölçüleri karışmaz: türe göre süzülür, numune ikisinde de var", () => {
    const catalog = {
      sizes: [
        { label: "Panel 28 in", verified: false, kind: "PANEL" },
        { label: "Mural 96 x 60 in", verified: false, kind: "MURAL" },
        { label: "Sample", verified: false, kind: "SAMPLE" },
      ],
      materials: [],
    };
    expect(sizesForKind(catalog.sizes, "SEAMLESS").map((x) => x.label)).toEqual(["Panel 28 in", "Sample"]);
    expect(sizesForKind(catalog.sizes, "MURAL").map((x) => x.label)).toEqual(["Mural 96 x 60 in", "Sample"]);
    expect(sizesForKind(catalog.sizes, null)).toHaveLength(3);
    const all = catalog.sizes.map((x) => x.label);
    const seamless = quickWallpaperFacts({ ...EMPTY_QUICK_WALLPAPER, kind: "SEAMLESS", sizeLabels: all }, [], catalog);
    expect(seamless.sizes.map((x) => x.label)).toEqual(["Panel 28 in", "Sample"]);
    const mural = quickWallpaperFacts({ ...EMPTY_QUICK_WALLPAPER, kind: "MURAL", sizeLabels: all }, [], catalog);
    expect(mural.sizes.map((x) => x.label)).toEqual(["Mural 96 x 60 in", "Sample"]);
  });
});
