import { describe, expect, it } from "vitest";
import { locateNav, NAV, NAV_GROUPS } from "@/components/shell/nav";
import { MODULES } from "@/lib/domain/access";
import { hiddenNavFor } from "@/lib/domain/shops";

describe("menü gruplaması", () => {
  it("mağazaya uyan her modül o mağazanın menüsünde tam bir kez yer alır", () => {
    for (const type of ["WALLPAPER_POD", "FIGURE_3D"] as const) {
      const hrefs = NAV_GROUPS[type].flatMap((g) => g.items.map((i) => i.href));
      const hidden = hiddenNavFor(type);
      for (const m of MODULES) expect(hrefs.filter((h) => h === m.href)).toHaveLength(hidden.includes(m.href) ? 0 : 1);
      expect(hrefs).toContain("/admin");
      expect(new Set(hrefs).size).toBe(hrefs.length);
      expect(hrefs.length).toBe(NAV.length - hidden.length);
    }
  });

  it("menü etiketleri Yönetim'deki modül adlarıyla aynıdır", () => {
    for (const m of MODULES) expect(NAV.find((n) => n.href === m.href)?.label).toBe(m.label);
  });

  it("alt sayfa doğru adımı ve sonraki adımı bulur", () => {
    const loc = locateNav("WALLPAPER_POD", "/mockup-studio/abc");
    expect(loc?.item.href).toBe("/mockup-studio");
    expect(loc?.group.step).toBe(2);
    expect(loc?.next?.item.href).toBe("/production");
  });

  it("sonraki adım gizli ve yakında gelecek modülleri atlar", () => {
    const hidden = hiddenNavFor("FIGURE_3D");
    expect(locateNav("FIGURE_3D", "/pricing", hidden)?.next?.item.href).toBe("/listings");
    expect(locateNav("WALLPAPER_POD", "/analytics")?.next).toBeNull();
    expect(locateNav("WALLPAPER_POD", "/settings/shops")?.next).toBeNull();
  });

  it("/intelligence yolu /intelligence-x gibi benzer önekle karışmaz", () => {
    expect(locateNav("WALLPAPER_POD", "/products-x")).toBeNull();
    expect(locateNav("WALLPAPER_POD", "/erisim-yok")).toBeNull();
  });
});
