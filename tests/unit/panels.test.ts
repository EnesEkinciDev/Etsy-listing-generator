import { describe, expect, it } from "vitest";
import { AGENCY_NAV, agencyHref, NAV } from "@/components/shell/nav";
import { requirementFor } from "@/lib/domain/access";
import { canReceiveMainAccess, MAIN_PANEL_PATH, panelFor } from "@/lib/domain/panels";

const none = { mainAccess: false, shopCount: 0, portalClientCount: 0, canCreateShop: false };

describe("e-postaya tanımlı yetki → panel", () => {
  it("ana panel yetkisi her şeyin önündedir; diğerleri kendi panelinde kalır", () => {
    expect(panelFor({ mainAccess: true, shopCount: 2, portalClientCount: 1, canCreateShop: true })).toBe("MAIN");
    expect(panelFor({ ...none, mainAccess: true })).toBe("MAIN");
    expect(panelFor({ ...none, shopCount: 1, canCreateShop: true })).toBe("SHOP");
    expect(panelFor({ ...none, portalClientCount: 1 })).toBe("PORTAL");
    expect(panelFor({ ...none, canCreateShop: true })).toBe("SETUP");
    expect(panelFor(none)).toBe("NONE");
  });

  it("yalnızca üretim müşterisi olan hesaba ana panel yetkisi verilemez", () => {
    expect(canReceiveMainAccess({ shopCount: 0, portalClientCount: 1, canCreateShop: false })).toBe(false);
    expect(canReceiveMainAccess({ shopCount: 1, portalClientCount: 0, canCreateShop: false })).toBe(true);
    expect(canReceiveMainAccess({ shopCount: 0, portalClientCount: 0, canCreateShop: true })).toBe(true);
  });
});

describe("ana panel menüsü", () => {
  it("ana panel adresleri mağaza menüsünde ve modül yetkilerinde yer almaz", () => {
    expect(AGENCY_NAV[0].href).toBe(MAIN_PANEL_PATH);
    for (const i of AGENCY_NAV.filter((n) => n.href.startsWith(MAIN_PANEL_PATH))) {
      expect(NAV.some((n) => n.href === i.href)).toBe(false);
      // Mağaza modülüne bağlı değil: sayfa ana panel yetkisini kendisi denetler.
      expect(requirementFor(i.href).kind).toBe("open");
    }
  });

  it("etkin öğeyi bulur ve mağaza sayfalarını karıştırmaz", () => {
    expect(agencyHref("/ana-panel")).toBe("/ana-panel");
    expect(agencyHref("/ana-panel/kullanicilar")).toBe("/ana-panel/kullanicilar");
    expect(agencyHref("/admin/basvurular")).toBe("/admin/basvurular");
    expect(agencyHref("/admin")).toBeNull();
    expect(agencyHref("/")).toBeNull();
  });
});
