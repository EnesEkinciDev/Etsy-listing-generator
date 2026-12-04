import { describe, expect, it } from "vitest";
import { DEFAULT_WEIGHTS, classify, computeOpportunity, validateWeights } from "@/lib/domain/scoring";

const full = (v: number, c = 0.9) =>
  Object.fromEntries(Object.keys(DEFAULT_WEIGHTS).map((k) => [k, { value: v, confidence: c }]));

describe("Product Opportunity Score", () => {
  it("tüm faktörler bilindiğinde ağırlıklı ortalamayı doğru hesaplar", () => {
    const inputs = {
      etsyDemand: { value: 80, confidence: 1 },
      competitionOpportunity: { value: 60, confidence: 1 },
      salesMomentum: { value: 70, confidence: 1 },
      keywordPurchaseIntent: { value: 90, confidence: 1 },
      pinterestTrendAlignment: { value: 50, confidence: 1 },
      profitability: { value: 40, confidence: 1 },
      visualConversionPotential: { value: 100, confidence: 1 },
      productDifferentiation: { value: 20, confidence: 1 },
      productionFeasibility: { value: 100, confidence: 1 },
    };
    // 80*25+60*15+70*15+90*10+50*10+40*10+100*5+20*5+100*5 = 6850 → 68.5
    const r = computeOpportunity(inputs);
    expect(r.opportunityScore).toBe(68.5);
    expect(r.coveragePct).toBe(100);
    expect(r.dataConfidence).toBe(100);
    expect(r.provisional).toBe(false);
    expect(r.classification).toBe("CONTROLLED_TEST");
  });

  it("eksik verileri sıfır kabul etmez; bilinen faktörlerle yeniden normalize eder", () => {
    const r = computeOpportunity({ etsyDemand: { value: 90, confidence: 0.8 }, profitability: { value: 60, confidence: 0.8 } });
    // (90*25 + 60*10) / 35 = 81.43 → sıfır kabul edilseydi 28.5 olurdu
    expect(r.opportunityScore).toBeCloseTo(81.4, 1);
    expect(r.provisional).toBe(true);
    expect(r.coveragePct).toBe(35);
    expect(r.missingFactors).toHaveLength(7);
  });

  it("null değer de eksik sayılır, 0 değeri ise gerçek veridir", () => {
    const a = computeOpportunity({ etsyDemand: { value: 80 }, salesMomentum: { value: null } });
    expect(a.knownFactors).toEqual(["etsyDemand"]);
    const b = computeOpportunity({ etsyDemand: { value: 80 }, salesMomentum: { value: 0 } });
    expect(b.knownFactors).toContain("salesMomentum");
    expect(b.opportunityScore).toBeLessThan(a.opportunityScore!);
  });

  it("opportunity ve confidence ayrı hesaplanır; düşük güvenli yüksek skor otomatik kuyruğa girmez", () => {
    const r = computeOpportunity(full(95, 0.2));
    expect(r.opportunityScore).toBe(95);
    expect(r.dataConfidence).toBe(20);
    expect(r.eligibleForAutoQueue).toBe(false);
    expect(r.blockers.join(" ")).toMatch(/güven/);
  });

  it("yüksek skor + yüksek güven + tam kapsam otomatik kuyruğa uygundur", () => {
    expect(computeOpportunity(full(90, 0.9)).eligibleForAutoQueue).toBe(true);
  });

  it("hiç veri yoksa skor null döner", () => {
    const r = computeOpportunity({});
    expect(r.opportunityScore).toBeNull();
    expect(r.classification).toBeNull();
    expect(r.eligibleForAutoQueue).toBe(false);
  });

  it("sınıflandırma eşiklerini uygular", () => {
    expect(classify(85)).toBe("PRIORITY_CANDIDATE");
    expect(classify(84.9)).toBe("HIGH_POTENTIAL");
    expect(classify(75)).toBe("HIGH_POTENTIAL");
    expect(classify(65)).toBe("CONTROLLED_TEST");
    expect(classify(50)).toBe("RESEARCH_REQUIRED");
    expect(classify(49.9)).toBe("LOW_PRIORITY");
  });

  it("ağırlık toplamı 100 değilse hata verir; özel ağırlıklar kullanılabilir", () => {
    expect(validateWeights({ ...DEFAULT_WEIGHTS, etsyDemand: 30 })).not.toHaveLength(0);
    expect(() => computeOpportunity({}, { ...DEFAULT_WEIGHTS, etsyDemand: 30 })).toThrow();
    const custom = { ...DEFAULT_WEIGHTS, etsyDemand: 20, profitability: 15 };
    const r = computeOpportunity({ etsyDemand: { value: 100 }, profitability: { value: 0 } }, custom);
    expect(r.opportunityScore).toBeCloseTo((100 * 20) / 35, 1);
  });

  it("aralık dışı değerleri reddeder", () => {
    expect(() => computeOpportunity({ etsyDemand: { value: 120 } })).toThrow();
  });
});
