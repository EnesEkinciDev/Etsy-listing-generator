import { describe, expect, it } from "vitest";
import { activeNavHref, locateSection } from "@/components/shell/nav";
import { applyRemember, rememberFromCookie } from "@/lib/auth/remember";
import { requirementFor } from "@/lib/domain/access";
import {
  applicationErrorMessage,
  applicationSchema,
  clientDraftFromApplication,
  normalizeShopUrl,
  onboardingSteps,
  portalShopSchema,
} from "@/lib/domain/client-applications";

const valid = {
  kind: "PRODUCTION_CLIENT",
  businessType: "FIGURE_3D",
  contactName: "  Ayşe Yılmaz ",
  email: " Ayse@Example.com ",
  phone: "+90 555 123 45 67",
  etsyShopName: "MythicMinis",
  etsyShopUrl: "https://www.etsy.com/shop/MythicMinis?ref=abc",
  products: "",
  monthlyOrders: "11–50",
  message: "",
  consent: "on",
};

describe("müşteri başvurusu", () => {
  it("Etsy mağaza linkini normalize eder", () => {
    expect(normalizeShopUrl("etsy.com/shop/MythicMinis")).toBe("https://www.etsy.com/shop/MythicMinis");
    expect(normalizeShopUrl("https://www.etsy.com/de/shop/MythicMinis?ref=x")).toBe("https://www.etsy.com/shop/MythicMinis");
    expect(normalizeShopUrl("MythicMinis")).toBe("https://www.etsy.com/shop/MythicMinis");
    expect(normalizeShopUrl("mysite.com/store")).toBe("https://mysite.com/store");
    expect(normalizeShopUrl("")).toBeNull();
    expect(normalizeShopUrl("not a url at all")).toBeNull();
  });

  it("formu temizler: e-posta küçük harf, boş alan null, onay zorunlu", () => {
    const p = applicationSchema.parse(valid);
    expect(p).toMatchObject({ contactName: "Ayşe Yılmaz", email: "ayse@example.com", products: null, message: null, etsyShopUrl: "https://www.etsy.com/shop/MythicMinis" });
    expect(applicationSchema.safeParse({ ...valid, consent: undefined }).success).toBe(false);
    expect(applicationSchema.safeParse({ ...valid, email: "x" }).success).toBe(false);
    expect(applicationSchema.safeParse({ ...valid, businessType: "OTHER" }).success).toBe(false);
    expect(applicationSchema.safeParse({ ...valid, monthlyOrders: "çok" }).success).toBe(false);
    expect(applicationSchema.safeParse({ ...valid, phone: "<script>" }).success).toBe(false);
  });

  it("onayda müşteri kaydı taslağı başvurudan gelir", () => {
    const p = applicationSchema.parse(valid);
    const d = clientDraftFromApplication({ ...p, createdAt: "2026-12-06T10:00:00Z" });
    expect(d).toMatchObject({ name: "MythicMinis", contactEmail: "ayse@example.com", contactName: "Ayşe Yılmaz", etsyShopName: "MythicMinis" });
    expect(d.notes).toContain("Aylık sipariş (beyan): 11–50");
  });

  it("veritabanı hata kodları anlaşılır mesaja çevrilir, iç ayrıntı sızmaz", () => {
    expect(applicationErrorMessage("BASVURU_TEKRAR")).toMatch(/bekleyen bir başvurunuz/);
    expect(applicationErrorMessage("relation x does not exist")).toBe("Başvuru kaydedilemedi. Lütfen daha sonra tekrar deneyin.");
  });

  it("portal mağaza formu mağaza adını zorunlu tutar", () => {
    expect(portalShopSchema.safeParse({ etsyShopName: "", etsyShopUrl: "", contactName: "", phone: "" }).success).toBe(false);
    expect(portalShopSchema.parse({ etsyShopName: "Shop", etsyShopUrl: "", contactName: "", phone: "" })).toEqual({ etsyShopName: "Shop", etsyShopUrl: null, contactName: null, phone: null });
  });

  it("karşılama adımları gerçek kayıtlardan tamamlanır", () => {
    const empty = onboardingSteps({ etsyShopName: null, contactName: null, priceCount: 0, orderCount: 0, earningCount: 0 });
    expect(empty.filter((s) => s.done)).toHaveLength(0);
    expect(empty.filter((s) => !s.optional)).toHaveLength(3);
    const full = onboardingSteps({ etsyShopName: "S", contactName: "A", priceCount: 2, orderCount: 1, earningCount: 0 });
    expect(full.filter((s) => s.done).map((s) => s.key)).toEqual(["shop", "prices", "orders"]);
  });

  it("başvurular sayfası yalnızca sahiplere açık, menüde kendi öğesini seçer; kurulum sayfası açık", () => {
    expect(requirementFor("/admin/basvurular")).toEqual({ kind: "admin" });
    expect(requirementFor("/kurulum")).toEqual({ kind: "open" });
    expect(activeNavHref(["/admin", "/admin/basvurular"], "/admin/basvurular")).toBe("/admin/basvurular");
    expect(activeNavHref(["/admin", "/admin/basvurular"], "/admin/prompts")).toBe("/admin");
    expect(locateSection("FIGURE_3D", "/admin/basvurular")?.item.label).toBe("Başvurular");
  });
});

describe("beni hatırla", () => {
  it("hatırlanmayan oturumda çerez süreleri kaldırılır, silme çerezine dokunulmaz", () => {
    expect(rememberFromCookie(undefined)).toBe(true);
    expect(rememberFromCookie("0")).toBe(false);
    expect(applyRemember({ path: "/", maxAge: 100, expires: new Date() }, false)).toEqual({ path: "/" });
    expect(applyRemember({ path: "/", maxAge: 100 }, true)).toEqual({ path: "/", maxAge: 100 });
    expect(applyRemember({ path: "/", maxAge: 0 }, false)).toEqual({ path: "/", maxAge: 0 });
  });
});
