import { describe, expect, it } from "vitest";
import { computeContribution, priceForMargin, priceVariants, recommendPrice, roundUpToEnding } from "@/lib/domain/pricing";
import type { FeeSchedule } from "@/lib/domain/types";

const fees: FeeSchedule = {
  id: "t",
  name: "test",
  shopCountry: "US",
  listingFee: 0.2,
  transactionFeePct: 0.065,
  paymentProcessingPct: 0.03,
  paymentProcessingFixed: 0.25,
  regulatoryFeePct: 0,
  currencyConversionPct: 0,
  offsiteAdsPct: 0.15,
  refundReservePct: 0,
  currency: "USD",
  verification: "VERIFIED",
  source: "test",
  verifiedAt: "2026-01-01",
};

describe("Pricing engine", () => {
  it("net katkı kârını tüm değişken maliyetlerle hesaplar", () => {
    const b = computeContribution({ price: 100, shippingCharged: 0, productionCost: 40, shippingCost: 10 }, fees);
    // fees: 0.2 + 6.5 + 3 + 0.25 = 9.95 → profit 100-40-10-9.95 = 40.05
    expect(b.totalVariableCosts).toBe(59.95);
    expect(b.contributionProfit).toBe(40.05);
    expect(b.contributionMarginPct).toBe(40.05);
  });

  it("indirim ve offsite ads ücretini uygular", () => {
    const b = computeContribution(
      { price: 100, shippingCharged: 0, productionCost: 40, shippingCost: 10, discountPct: 0.2, offsiteAdsApplies: true },
      fees,
    );
    expect(b.netSalesRevenue).toBe(80);
    expect(b.offsiteAdsFee).toBe(12);
  });

  it("negatif katkı kârını tespit eder ve satışa hazır kabul etmez", () => {
    const r = recommendPrice({ price: 20, shippingCharged: 0, productionCost: 25, shippingCost: 5 }, fees, {
      minMarginPct: 20,
      targetMarginPct: 35,
    });
    expect(r.negativeContribution).toBe(true);
    expect(r.readyForSale).toBe(false);
  });

  it("break-even fiyatında kâr ~0, hedef marj fiyatında marj hedefe eşittir", () => {
    const base = { shippingCharged: 0, productionCost: 40, shippingCost: 10 };
    const be = priceForMargin(base, fees, 0)!;
    expect(Math.abs(computeContribution({ ...base, price: be }, fees).contributionProfit)).toBeLessThan(0.02);
    const t = priceForMargin(base, fees, 40)!;
    expect(computeContribution({ ...base, price: t }, fees).contributionMarginPct!).toBeCloseTo(40, 0);
  });

  it("promosyon fiyatı minimum marjın altına düşmez", () => {
    const r = recommendPrice({ price: 120, shippingCharged: 0, productionCost: 40, shippingCost: 10 }, fees, {
      minMarginPct: 25,
      targetMarginPct: 40,
    });
    expect(r.recommendedPromotionalPrice).not.toBeNull();
    const atPromo = computeContribution(
      { price: r.recommendedPromotionalPrice!, shippingCharged: 0, productionCost: 40, shippingCost: 10 },
      fees,
    );
    expect(atPromo.contributionMarginPct!).toBeGreaterThanOrEqual(25 - 0.1);
    expect(r.competitivePrice).toBeNull();
  });

  it("her varyasyonu ayrı fiyatlandırır; eksik maliyeti tahmin etmez", () => {
    const rows = priceVariants(
      [
        { variantId: "a", label: "P&S 28x13", price: 13, productionCost: 6, shippingCost: 3 },
        { variantId: "b", label: "Mural 96x72", price: 180, productionCost: 95, shippingCost: 20 },
        { variantId: "c", label: "Vinyl panel", price: 90, productionCost: null, shippingCost: 10 },
        { variantId: "d", label: "Ucuz", price: 10, productionCost: 12, shippingCost: 3 },
      ],
      fees,
      { minMarginPct: 20, targetMarginPct: 35 },
    );
    expect(rows.map((r) => r.status)).toEqual(["BELOW_MIN_MARGIN", "OK", "MISSING_COST", "NEGATIVE"]);
    expect(rows[0].recommendation!.recommendedRegularPrice).not.toEqual(rows[1].recommendation!.recommendedRegularPrice);
  });

  it("doğrulanmamış ücret tablosunda uyarı verir", () => {
    const r = recommendPrice({ price: 100, shippingCharged: 0, productionCost: 40, shippingCost: 10 }, { ...fees, verification: "UNVERIFIED" }, {
      minMarginPct: 20,
      targetMarginPct: 35,
    });
    expect(r.warnings.join(" ")).toMatch(/doğrulanmadı/);
  });

  it("fiyatı yalnızca yukarı yuvarlar", () => {
    expect(roundUpToEnding(41.2)).toBe(41.99);
    expect(roundUpToEnding(41.995)).toBe(42.99);
    expect(roundUpToEnding(41.99)).toBe(41.99);
  });
});
