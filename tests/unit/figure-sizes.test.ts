import { describe, expect, it } from "vitest";
import { filterClientOrders, parseOrderFilter } from "@/lib/domain/client-order-filter";
import type { ClientOrder } from "@/lib/domain/client-orders";
import { effectiveRulesFor, priceOrder, sizePriceFor, type ClientPriceRule } from "@/lib/domain/client-pricing";
import { attachSizeAndFinish, figureSizeLabel, finishFromText, heightFromText, matchSizeFromText, sizeCostBreakdown, sizeMargin } from "@/lib/domain/figure-sizes";

let n = 0;
const rule = (p: Partial<ClientPriceRule>): ClientPriceRule => ({
  id: `r${++n}`,
  clientId: null,
  label: "Kural",
  sku: null,
  keyword: null,
  variationKeyword: null,
  sizeId: null,
  finish: null,
  unitPrice: 10,
  currency: "USD",
  active: true,
  note: null,
  createdAt: `2026-12-06T00:00:${String(n).padStart(2, "0")}Z`,
  updatedAt: "",
  ...p,
});

const sizes = [4, 8, 12, 21].map((h) => ({ id: `s${h}`, heightIn: h, widthIn: h, active: true, label: figureSizeLabel(h) }));

describe("Boy başına maliyet", () => {
  const full = { finish: "PAINTED" as const, materialCost: 5, printCost: 3, prepCost: 4, paintCost: 20, packagingCost: 2, shippingCost: 8, otherCost: null };
  it("eksik kalem 0 sayılmaz, toplam null olur", () => {
    const b = sizeCostBreakdown({ ...full, printCost: null }, "PAINTED");
    expect(b.total).toBeNull();
    expect(b.missing).toEqual(["Baskı (makine, elektrik)"]);
    expect(sizeCostBreakdown(null, "PAINTED").missing).toHaveLength(6);
  });
  it("diğer boşsa yok sayılır; boyasızda boyama 0", () => {
    expect(sizeCostBreakdown(full, "PAINTED").total).toBe(42);
    expect(sizeCostBreakdown({ ...full, paintCost: null, finish: "UNPAINTED" }, "UNPAINTED").total).toBe(22);
  });
  it("marj: fiyat veya maliyet yoksa null", () => {
    expect(sizeMargin(60, 42)).toEqual({ profit: 18, marginPct: 30 });
    expect(sizeMargin(null, 42).profit).toBeNull();
    expect(sizeMargin(60, null).marginPct).toBeNull();
  });
});

describe("Etsy varyasyonundan boy/bitiş", () => {
  it("inç, tırnak ve cm biçimlerini okur", () => {
    expect(heightFromText("Size: 12 inch, Finish: Painted")).toBe(12);
    expect(heightFromText('Height: 8"')).toBe(8);
    expect(heightFromText("Size: 30.5 cm")).toBe(12.01);
    expect(heightFromText("Color: Red")).toBeNull();
  });
  it("en yakın boy ±0.3 in içinde eşleşir", () => {
    expect(matchSizeFromText(sizes, "Size: 30.5 cm / 12 in")?.id).toBe("s12");
    expect(matchSizeFromText(sizes, "Size: 10 inch")).toBeNull();
  });
  it("bitiş", () => {
    expect(finishFromText("Finish: Unpainted")).toBe("UNPAINTED");
    expect(finishFromText("Hand-Painted")).toBe("PAINTED");
    expect(finishFromText("boyalı")).toBe("PAINTED");
    expect(finishFromText("Size: 8 inch")).toBeNull();
  });
  it("içe aktarılan satırlara boy ekler; boy yoksa bitiş de eklenmez", () => {
    const rows = attachSizeAndFinish(
      [
        { itemName: "Kratos Figure", variations: "Size: 8 inch, Finish: Unpainted" },
        { itemName: "Painted Zeus", variations: "Size: 9 inch" },
      ],
      sizes,
    );
    expect(rows[0]).toMatchObject({ sizeId: "s8", finish: "UNPAINTED" });
    expect(rows[1]).toMatchObject({ sizeId: null, finish: null });
  });
});

describe("Boya bağlı fiyat", () => {
  const rules = [
    rule({ id: "s12-p", sizeId: "s12", finish: "PAINTED", unitPrice: 60 }),
    rule({ id: "s12-any", sizeId: "s12", unitPrice: 40 }),
    rule({ id: "own-s12-p", clientId: "c1", sizeId: "s12", finish: "PAINTED", unitPrice: 55 }),
    rule({ id: "kratos", keyword: "kratos", unitPrice: 90 }),
    rule({ id: "kratos-12", keyword: "kratos", sizeId: "s12", unitPrice: 95 }),
  ];
  const o = (p: Partial<Parameters<typeof priceOrder>[2]>) => ({ sku: null, itemName: "Athena", variations: null, sizeId: "s12", finish: "PAINTED" as const, quantity: 2, ...p });
  it("boy + bitiş eşleşir; bitişsiz kural her iki bitişe uyar", () => {
    expect(priceOrder(rules, "c2", o({}))).toEqual({ priceRuleId: "s12-p", unitPrice: 60, amountDue: 120 });
    expect(priceOrder(rules, "c2", o({ finish: "UNPAINTED" })).priceRuleId).toBe("s12-any");
    expect(priceOrder(rules, "c2", o({ sizeId: "s8" })).priceRuleId).toBeNull();
  });
  it("müşteriye özel boy fiyatı ve ürün adına özel fiyat önce gelir", () => {
    expect(priceOrder(rules, "c1", o({})).priceRuleId).toBe("own-s12-p");
    expect(priceOrder(rules, "c2", o({ itemName: "Kratos Statue" })).priceRuleId).toBe("kratos-12");
    expect(priceOrder(rules, "c2", o({ itemName: "Kratos Statue", sizeId: "s8" })).priceRuleId).toBe("kratos");
  });
  it("boyutsuz sipariş boy kuralına uymaz; seçilen kural boyla tutarlı olmalı", () => {
    expect(priceOrder(rules, "c2", o({ sizeId: null, finish: null })).priceRuleId).toBeNull();
    expect(priceOrder(rules, "c2", o({ sizeId: "s8" }), "s12-p").priceRuleId).toBeNull();
  });
  it("portal boy tablosu ve müşteriye özel boy fiyatı varsayılanı gizler", () => {
    expect(sizePriceFor(rules, "c1", "s12", "PAINTED")?.unitPrice).toBe(55);
    expect(sizePriceFor(rules, "c2", "s12", "UNPAINTED")?.unitPrice).toBe(40);
    expect(effectiveRulesFor(rules, "c1").map((r) => r.id)).not.toContain("s12-p");
  });
});

describe("Müşteri siparişleri filtresi", () => {
  const base: Omit<ClientOrder, "id" | "clientId" | "status" | "createdAt"> = {
    dedupeKey: "k", sourceType: "MANUAL", externalOrderId: null, transactionId: null, saleDate: null, itemName: "Kratos", variations: null, sku: null,
    quantity: 1, itemTotal: null, currency: "USD", shipName: "Jane Doe", shipAddress1: null, shipAddress2: null, shipCity: null, shipState: null,
    shipZip: null, shipCountry: null, dateShipped: null, trackingCode: null, teamNote: null, unitPrice: null, amountDue: null, priceRuleId: null,
    priceManual: false, sizeId: null, finish: null, origin: "REAL", uploadedBy: null, updatedAt: "",
  };
  const orders: ClientOrder[] = [
    { ...base, id: "1", clientId: "11111111-1111-1111-1111-111111111111", status: "RECEIVED", createdAt: "2026-12-01", sizeId: "22222222-2222-2222-2222-222222222222", finish: "PAINTED" },
    { ...base, id: "2", clientId: "11111111-1111-1111-1111-111111111111", status: "SHIPPED", createdAt: "2026-12-03" },
    { ...base, id: "3", clientId: "33333333-3333-3333-3333-333333333333", status: "IN_PRODUCTION", createdAt: "2026-12-02", itemName: "Zeus" },
    { ...base, id: "4", clientId: "33333333-3333-3333-3333-333333333333", status: "PACKED", createdAt: "2026-11-30" },
    { ...base, id: "5", clientId: "33333333-3333-3333-3333-333333333333", status: "DELIVERED", createdAt: "2026-11-29" },
  ];
  it("varsayılan: hepsi, en yeni üstte", () => {
    expect(filterClientOrders(orders, parseOrderFilter({})).map((o) => o.id)).toEqual(["2", "3", "1", "4", "5"]);
  });
  it("müşteri, açık durum, boy, bitiş ve arama", () => {
    const f = (sp: Record<string, string>) => filterClientOrders(orders, parseOrderFilter(sp)).map((o) => o.id);
    expect(f({ client: "11111111-1111-1111-1111-111111111111" })).toEqual(["2", "1"]);
    expect(f({ status: "OPEN" })).toEqual(["3", "1", "4"]);
    expect(f({ size: "22222222-2222-2222-2222-222222222222", finish: "PAINTED" })).toEqual(["1"]);
    expect(f({ q: "zeus" })).toEqual(["3"]);
    expect(parseOrderFilter({ client: "not-a-uuid", status: "BOGUS" })).toMatchObject({ clientId: null, status: "ALL" });
  });
});
