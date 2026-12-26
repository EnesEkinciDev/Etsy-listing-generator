import { describe, expect, it } from "vitest";
import { DEFAULT_FEE_SCHEDULE } from "@/lib/domain/defaults";
import { isPathAllowed } from "@/lib/domain/access";
import { marginProblem, parseAmount, parseMargin, priceSizeRow, resolveVariant, type SizePriceValues } from "@/lib/domain/figure-pricing";
import type { FigureSizeCost } from "@/lib/domain/figure-sizes";
import { DEFAULT_FIGURE_SETTINGS, type FigureVariant } from "@/lib/domain/figures";

const NO_USAGE = { hasUsage: false, total: null, missing: [] };
const OPTS = { minMarginPct: 25, targetMarginPct: 40 };
const values = (p: Partial<SizePriceValues> = {}): SizePriceValues => ({
  materialCost: 6, printCost: 3, prepCost: 5, paintCost: 25, packagingCost: 2, otherCost: null, shippingCost: 9, shippingCharged: 0, salePrice: 160, clientPrice: 70, ...p,
});
const row = (p: Partial<FigureSizeCost> = {}): FigureSizeCost => {
  const { clientPrice, ...v } = values();
  void clientPrice;
  return { id: "c", sizeId: "s", finish: "PAINTED", printMaterial: null, printHours: null, note: null, createdAt: "", updatedAt: "", ...v, ...p };
};
const variant = (p: Partial<FigureVariant> = {}): FigureVariant => ({
  id: "v", productId: "p", sizeId: "s", finish: "PAINTED", printMaterial: null, materialQty: null, printHours: null, prepHours: null, paintHours: null, extraCost: null,
  packagingCost: null, shippingCost: null, shippingCharged: null, price: null, currency: "USD", costSource: null, costVerifiedAt: null, active: true, createdAt: "", updatedAt: "", ...p,
});

describe("tutar girişi", () => {
  it("virgül ve nokta ondalıktır; belirsiz ya da geçersiz metin reddedilir", () => {
    expect(parseAmount("12,50")).toBe(12.5);
    expect(parseAmount(" $12.5 ")).toBe(12.5);
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("0")).toBe(0);
    for (const bad of ["1.250,00", "1,250", "-3", "abc", "12.555"]) expect(parseAmount(bad), bad).toBeNaN();
  });
});

describe("boy × bitiş fiyat satırı", () => {
  it("maliyeti toplar, kârı Etsy ücretleri ve mağaza indiriminden sonra hesaplar", () => {
    const full = priceSizeRow(values(), "PAINTED", NO_USAGE, DEFAULT_FEE_SCHEDULE, OPTS, null);
    expect(full.totalCost).toBe(50);
    expect(full.clientProfit).toBe(20);
    expect(full.profit!).toBeLessThan(110);
    const sale = priceSizeRow(values(), "PAINTED", NO_USAGE, DEFAULT_FEE_SCHEDULE, OPTS, 45);
    expect(sale.paidPrice).toBe(88);
    expect(sale.profit!).toBeLessThan(full.profit!);
  });

  it("boyasızda boyama yoktur; eksik kalem 0 sayılmaz", () => {
    expect(priceSizeRow(values({ paintCost: null }), "UNPAINTED", NO_USAGE, DEFAULT_FEE_SCHEDULE, OPTS, null).totalCost).toBe(25);
    const p = priceSizeRow(values({ prepCost: null, shippingCharged: null }), "PAINTED", NO_USAGE, DEFAULT_FEE_SCHEDULE, OPTS, null);
    expect(p.totalCost).toBeNull();
    expect(p.profit).toBeNull();
    expect(p.missing).toHaveLength(2);
  });
});

describe("kâr marjı", () => {
  it("metinden okunur; boş, geçersiz ve 100 üstü reddedilir", () => {
    expect(parseMargin("%35")).toBe(35);
    expect(parseMargin("32,5")).toBe(32.5);
    for (const bad of ["", "abc", "-5", "100"]) expect(parseMargin(bad), bad).toBeNull();
  });

  it("minimum marjın altına inemez", () => {
    expect(marginProblem(25, 25)).toBeNull();
    expect(marginProblem(20, 25)).toContain("%25");
    expect(marginProblem(null, 25)).not.toBeNull();
  });

  it("önerilen fiyat seçilen marjı mağaza indiriminden sonra da sağlar ve marjla artar", () => {
    const at = (targetMarginPct: number, sale: number | null, salePrice: number | null = null) =>
      priceSizeRow(values({ salePrice }), "PAINTED", NO_USAGE, DEFAULT_FEE_SCHEDULE, { minMarginPct: 25, targetMarginPct }, sale);
    for (const sale of [null, 45])
      for (const m of [30, 40, 50]) {
        const suggested = at(m, sale).recommendedPrice!;
        const applied = at(m, sale, suggested).marginPct!;
        expect(applied).toBeGreaterThanOrEqual(m);
        expect(applied).toBeLessThan(m + 1);
      }
    expect(at(50, null).recommendedPrice!).toBeGreaterThan(at(30, null).recommendedPrice!);
    // Etsy ücretleri yüzünden ulaşılamayan marjda fiyat uydurulmaz.
    expect(at(95, null).recommendedPrice).toBeNull();
  });
});

describe("tablonun figür ürününe yansıması", () => {
  it("boş varyasyon fiyat, kargo ve maliyeti tablodan alır; kargo iki kez sayılmaz", () => {
    const r = resolveVariant(variant(), row(), NO_USAGE, DEFAULT_FIGURE_SETTINGS, 8);
    expect(r.variant).toMatchObject({ price: 160, shippingCost: 9, shippingCharged: 0 });
    expect(r.unitCost.total).toBe(41);
    expect(r.fromTable).toEqual({ cost: true, shippingCost: true, shippingCharged: true, price: true });
  });

  it("ürüne özel değer önce gelir (0 dahil)", () => {
    const r = resolveVariant(variant({ price: 199, shippingCost: 0, packagingCost: 4 }), row(), NO_USAGE, DEFAULT_FIGURE_SETTINGS, 8);
    expect(r.variant).toMatchObject({ price: 199, shippingCost: 0 });
    expect(r.unitCost.total).toBe(43);
    expect(r.fromTable.price).toBe(false);
  });

  it("ürüne özel miktar/süre girilmişse atölye oranları kullanılır; tablo yoksa hiçbir şey uydurulmaz", () => {
    expect(resolveVariant(variant({ printHours: 5 }), row(), NO_USAGE, DEFAULT_FIGURE_SETTINGS, 8).fromTable.cost).toBe(false);
    const none = resolveVariant(variant(), null, NO_USAGE, DEFAULT_FIGURE_SETTINGS, 8);
    expect(none.unitCost.total).toBeNull();
    expect(none.variant.price).toBeNull();
  });

  it("migration öncesi satırda fiyat sütunları yoktur: fiyat bilinmiyor kalır", () => {
    const old = row();
    delete old.salePrice;
    delete old.shippingCharged;
    expect(resolveVariant(variant(), old, NO_USAGE, DEFAULT_FIGURE_SETTINGS, 8).variant).toMatchObject({ price: null, shippingCharged: null });
  });
});

it("Fiyat & maliyet sayfasını Ürünler ya da Müşteriler yetkisi açar", () => {
  const m = (modules: ("products" | "clients" | "listings")[]) => ({ role: "EDITOR" as const, modules });
  expect(isPathAllowed(m(["products"]), "/sizes")).toBe(true);
  expect(isPathAllowed(m(["clients"]), "/sizes")).toBe(true);
  expect(isPathAllowed(m(["listings"]), "/sizes")).toBe(false);
});
