import { describe, expect, it } from "vitest";
import { locateSection, NAV, NAV_SECTIONS, visibleSections } from "@/components/shell/nav";
import { MODULES } from "@/lib/domain/access";
import { hiddenNavFor } from "@/lib/domain/shops";

describe("menü bölümleri", () => {
  it("her iş modelinde menü en fazla 7 bölümdür ve her sayfa tam bir kez yer alır", () => {
    for (const type of ["WALLPAPER_POD", "FIGURE_3D"] as const) {
      expect(NAV_SECTIONS[type].length).toBeLessThanOrEqual(7);
      const hrefs = NAV_SECTIONS[type].flatMap((s) => s.items.map((i) => i.href));
      expect(new Set(hrefs).size).toBe(hrefs.length);
      expect(hrefs.length).toBe(NAV.length);
      expect(hrefs).toContain("/admin");
    }
  });

  it("iş modeline uymayan sayfalar görünür bölümlerden düşer", () => {
    const fig = visibleSections("FIGURE_3D", hiddenNavFor("FIGURE_3D")).flatMap((s) => s.items.map((i) => i.href));
    expect(fig).not.toContain("/design-studio");
    expect(fig).not.toContain("/production");
    expect(fig).toContain("/sizes");
    const wp = visibleSections("WALLPAPER_POD", hiddenNavFor("WALLPAPER_POD")).flatMap((s) => s.items.map((i) => i.href));
    expect(wp).not.toContain("/sizes");
    // Yakında gelecek modül menüde görünmez
    expect(wp).not.toContain("/automations");
  });

  it("menü etiketleri Yönetim'deki modül adlarıyla aynıdır", () => {
    for (const m of MODULES) expect(NAV.find((n) => n.href === m.href)?.label).toBe(m.label);
  });

  it("alt sayfa doğru bölümü ve sekmeyi bulur", () => {
    const loc = locateSection("WALLPAPER_POD", "/mockup-studio/abc");
    expect(loc?.section.key).toBe("products");
    expect(loc?.item.href).toBe("/mockup-studio");
    expect(locateSection("WALLPAPER_POD", "/settings/shops")?.item.href).toBe("/settings");
    expect(locateSection("WALLPAPER_POD", "/production")?.section.key).toBe("settings");
  });

  it("yetkisiz sayfa sekmelerde görünmez; bölümün tüm sayfaları gizliyse bölüm de gizlenir", () => {
    const loc = locateSection("WALLPAPER_POD", "/listings", ["/pinterest"]);
    expect(loc?.items.map((i) => i.href)).toEqual(["/listings"]);
    expect(visibleSections("WALLPAPER_POD", ["/listings", "/pinterest"]).some((s) => s.section.key === "marketing")).toBe(false);
  });

  it("benzer önekli yollar karışmaz", () => {
    expect(locateSection("WALLPAPER_POD", "/products-x")).toBeNull();
    expect(locateSection("WALLPAPER_POD", "/erisim-yok")).toBeNull();
  });
});
