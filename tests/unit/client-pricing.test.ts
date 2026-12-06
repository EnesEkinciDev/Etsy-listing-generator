import { describe, expect, it } from "vitest";
import { dueSummary, effectiveRulesFor, matchPriceRule, priceOrder, type ClientPriceRule } from "@/lib/domain/client-pricing";
import { monthlyOrderSummary } from "@/lib/domain/client-orders";

let n = 0;
const rule = (p: Partial<ClientPriceRule>): ClientPriceRule => ({
  id: `r${++n}`,
  clientId: null,
  label: "Figür",
  sku: null,
  keyword: null,
  variationKeyword: null,
  sizeId: null,
  finish: null,
  unitPrice: 10,
  currency: "USD",
  active: true,
  note: null,
  createdAt: `2026-12-05T00:00:${String(n).padStart(2, "0")}Z`,
  updatedAt: "",
  ...p,
});

describe("Müşteri fiyat listesi", () => {
  const C = "client-1";
  const rules = [
    rule({ id: "kw", keyword: "kratos", unitPrice: 30 }),
    rule({ id: "kw-12", keyword: "kratos", variationKeyword: "12 inch", unitPrice: 45 }),
    rule({ id: "kw-long", keyword: "kratos figure", unitPrice: 35 }),
    rule({ id: "sku", sku: "MD-0001", unitPrice: 50 }),
    rule({ id: "own", clientId: C, keyword: "kratos", unitPrice: 25 }),
    rule({ id: "other", clientId: "client-2", keyword: "athena", unitPrice: 1 }),
    rule({ id: "off", keyword: "athena", unitPrice: 99, active: false }),
  ];

  it("müşteriye özel > SKU > varyasyon > uzun kelime", () => {
    expect(matchPriceRule(rules, C, { sku: null, itemName: "Kratos Figure", variations: null })?.id).toBe("own");
    expect(matchPriceRule(rules, "x", { sku: "md-0001 ", itemName: "Kratos Figure", variations: "12 inch" })?.id).toBe("sku");
    expect(matchPriceRule(rules, "x", { sku: null, itemName: "Kratos Figure", variations: "Size: 12 inch" })?.id).toBe("kw-12");
    expect(matchPriceRule(rules, "x", { sku: null, itemName: "Big Kratos Figure", variations: null })?.id).toBe("kw-long");
    expect(matchPriceRule(rules, "x", { sku: null, itemName: "Athena Bust", variations: null })).toBeNull();
    expect(matchPriceRule(rules, "client-2", { sku: null, itemName: "Athena Bust", variations: null })?.id).toBe("other");
  });

  it("tutar = birim × adet; eşleşme yoksa null (0 değil); seçilen kural geçerliyse o", () => {
    expect(priceOrder(rules, "x", { sku: null, itemName: "Kratos", variations: null, quantity: 3 })).toEqual({ priceRuleId: "kw", unitPrice: 30, amountDue: 90 });
    expect(priceOrder(rules, "x", { sku: null, itemName: "?", variations: null, quantity: 3 })).toEqual({ priceRuleId: null, unitPrice: null, amountDue: null });
    expect(priceOrder(rules, "x", { sku: null, itemName: "?", variations: null, quantity: null }, "sku").amountDue).toBe(50);
    // başka müşterinin kuralı seçilemez
    expect(priceOrder(rules, "x", { sku: null, itemName: "?", variations: null, quantity: 1 }, "other").amountDue).toBeNull();
  });

  it("müşterinin gördüğü liste: özel fiyat aynı adlı varsayılanı gizler, pasif ve başkasının kuralı görünmez", () => {
    const list = [rule({ id: "d1", label: "Kratos 12", keyword: "k", unitPrice: 40 }), rule({ id: "o1", clientId: C, label: "kratos 12", keyword: "k", unitPrice: 30 }), ...rules];
    const ids = effectiveRulesFor(list, C).map((r) => r.id);
    expect(ids).toContain("o1");
    expect(ids).not.toContain("d1");
    expect(ids).not.toContain("other");
    expect(ids).not.toContain("off");
  });

  it("ödenecek özet: iptaller hariç, fiyatsız satırlar ayrı sayılır", () => {
    expect(
      dueSummary([
        { amountDue: 10.1, status: "RECEIVED" },
        { amountDue: null, status: "RECEIVED" },
        { amountDue: 5, status: "CANCELLED" },
        { amountDue: 0.2, status: "SHIPPED" },
      ]),
    ).toEqual({ total: 10.3, pricedLines: 2, unpricedLines: 1 });
    expect(dueSummary([{ amountDue: null, status: "RECEIVED" }]).total).toBeNull();
    const m = monthlyOrderSummary([
      { saleDate: "2026-11-01", externalOrderId: "1", quantity: 1, itemTotal: 80, status: "RECEIVED", amountDue: 30 },
      { saleDate: "2026-11-02", externalOrderId: "2", quantity: 1, itemTotal: 80, status: "RECEIVED", amountDue: null },
    ]);
    expect(m[0]).toMatchObject({ due: 30, unpriced: 1 });
  });
});
