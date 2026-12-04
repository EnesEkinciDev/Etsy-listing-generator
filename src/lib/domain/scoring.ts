/**
 * Product Opportunity Score (0–100) ve Data Confidence Score (0–100).
 *
 * Kurallar (spec §11):
 * - Eksik faktör SIFIR kabul edilmez; skor bilinen faktörler üzerinden yeniden
 *   normalize edilir ve "geçici" (provisional) olarak işaretlenir.
 * - Opportunity ve Confidence ayrı hesaplanır.
 * - Skor bir satış olasılığı yüzdesi DEĞİLDİR.
 * - Düşük güvenli yüksek skorlar otomatik üretim sırasına alınmaz.
 */

export const OPPORTUNITY_FACTORS = [
  "etsyDemand",
  "competitionOpportunity",
  "salesMomentum",
  "keywordPurchaseIntent",
  "pinterestTrendAlignment",
  "profitability",
  "visualConversionPotential",
  "productDifferentiation",
  "productionFeasibility",
] as const;
export type OpportunityFactor = (typeof OPPORTUNITY_FACTORS)[number];

export type ScoreWeights = Record<OpportunityFactor, number>;

export const DEFAULT_WEIGHTS: ScoreWeights = {
  etsyDemand: 25,
  competitionOpportunity: 15,
  salesMomentum: 15,
  keywordPurchaseIntent: 10,
  pinterestTrendAlignment: 10,
  profitability: 10,
  visualConversionPotential: 5,
  productDifferentiation: 5,
  productionFeasibility: 5,
};

export const FACTOR_LABELS: Record<OpportunityFactor, string> = {
  etsyDemand: "Etsy talebi",
  competitionOpportunity: "Rekabet fırsatı",
  salesMomentum: "Satış momentumu",
  keywordPurchaseIntent: "Keyword satın alma niyeti",
  pinterestTrendAlignment: "Pinterest trend uyumu",
  profitability: "Kârlılık",
  visualConversionPotential: "Görsel dönüşüm potansiyeli",
  productDifferentiation: "Ürün farklılaşması",
  productionFeasibility: "Üretim uygunluğu",
};

export interface FactorInput {
  /** 0–100 arası normalize değer. null/undefined = veri yok. */
  value: number | null | undefined;
  /** 0–1 arası: bu faktörün verisine ne kadar güvenildiği. Varsayılan 0.5. */
  confidence?: number;
  /** Kanıt kaynağı açıklaması (zorunlu değil ama önerilir). */
  source?: string | null;
}

export type FactorInputs = Partial<Record<OpportunityFactor, FactorInput>>;

export type OpportunityClass =
  | "PRIORITY_CANDIDATE"
  | "HIGH_POTENTIAL"
  | "CONTROLLED_TEST"
  | "RESEARCH_REQUIRED"
  | "LOW_PRIORITY";

export const CLASS_LABELS: Record<OpportunityClass, string> = {
  PRIORITY_CANDIDATE: "Priority Candidate",
  HIGH_POTENTIAL: "High Potential",
  CONTROLLED_TEST: "Controlled Test",
  RESEARCH_REQUIRED: "Research Required",
  LOW_PRIORITY: "Low Priority",
};

export interface ScoreThresholds {
  /** Otomatik üretim kuyruğu için minimum Data Confidence (0–100). */
  minConfidenceForAutoQueue: number;
  /** Otomatik üretim kuyruğu için minimum veri kapsamı (0–100, ağırlık yüzdesi). */
  minCoverageForAutoQueue: number;
}

export const DEFAULT_THRESHOLDS: ScoreThresholds = {
  minConfidenceForAutoQueue: 60,
  minCoverageForAutoQueue: 70,
};

export interface OpportunityResult {
  /** Bilinen faktörlerin yeniden normalize ağırlıklı ortalaması. Hiç veri yoksa null. */
  opportunityScore: number | null;
  /** Ağırlık bazında güven (eksik faktörler 0 güven katar). */
  dataConfidence: number;
  /** Bilinen faktörlerin toplam ağırlığı / toplam ağırlık × 100. */
  coveragePct: number;
  provisional: boolean;
  classification: OpportunityClass | null;
  missingFactors: OpportunityFactor[];
  knownFactors: OpportunityFactor[];
  eligibleForAutoQueue: boolean;
  /** Otomatik kuyruğa alınmama nedenleri (Türkçe). */
  blockers: string[];
}

export function validateWeights(weights: ScoreWeights): string[] {
  const errors: string[] = [];
  for (const f of OPPORTUNITY_FACTORS) {
    const w = weights[f];
    if (typeof w !== "number" || !Number.isFinite(w) || w < 0) {
      errors.push(`${FACTOR_LABELS[f]} ağırlığı geçersiz.`);
    }
  }
  const total = OPPORTUNITY_FACTORS.reduce((s, f) => s + (weights[f] ?? 0), 0);
  if (Math.abs(total - 100) > 1e-9) errors.push(`Ağırlıkların toplamı 100 olmalı (şu an ${total}).`);
  return errors;
}

export function classify(score: number): OpportunityClass {
  if (score >= 85) return "PRIORITY_CANDIDATE";
  if (score >= 75) return "HIGH_POTENTIAL";
  if (score >= 65) return "CONTROLLED_TEST";
  if (score >= 50) return "RESEARCH_REQUIRED";
  return "LOW_PRIORITY";
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const round1 = (n: number) => Math.round(n * 10) / 10;

export function computeOpportunity(
  inputs: FactorInputs,
  weights: ScoreWeights = DEFAULT_WEIGHTS,
  thresholds: ScoreThresholds = DEFAULT_THRESHOLDS,
): OpportunityResult {
  const weightErrors = validateWeights(weights);
  if (weightErrors.length) throw new Error(weightErrors.join(" "));

  const known: OpportunityFactor[] = [];
  const missing: OpportunityFactor[] = [];
  let weightedSum = 0;
  let knownWeight = 0;
  let confidenceSum = 0;

  for (const f of OPPORTUNITY_FACTORS) {
    const input = inputs[f];
    const v = input?.value;
    if (v === null || v === undefined || !Number.isFinite(v)) {
      missing.push(f);
      continue;
    }
    if (v < 0 || v > 100) throw new Error(`${FACTOR_LABELS[f]} değeri 0–100 aralığında olmalı.`);
    const c = clamp(input?.confidence ?? 0.5, 0, 1);
    known.push(f);
    weightedSum += v * weights[f];
    knownWeight += weights[f];
    confidenceSum += c * weights[f];
  }

  const coveragePct = round1(knownWeight); // toplam ağırlık 100
  const dataConfidence = round1(confidenceSum);
  const opportunityScore = knownWeight > 0 ? round1(weightedSum / knownWeight) : null;
  const provisional = missing.length > 0;
  const classification = opportunityScore === null ? null : classify(opportunityScore);

  const blockers: string[] = [];
  if (opportunityScore === null) blockers.push("Hiç faktör verisi yok.");
  if (dataConfidence < thresholds.minConfidenceForAutoQueue)
    blockers.push(`Veri güveni düşük (${dataConfidence} < ${thresholds.minConfidenceForAutoQueue}).`);
  if (coveragePct < thresholds.minCoverageForAutoQueue)
    blockers.push(`Veri kapsamı yetersiz (%${coveragePct} < %${thresholds.minCoverageForAutoQueue}).`);
  if (classification && classification !== "PRIORITY_CANDIDATE" && classification !== "HIGH_POTENTIAL")
    blockers.push("Skor sınıfı otomatik üretim için yeterli değil.");

  return {
    opportunityScore,
    dataConfidence,
    coveragePct,
    provisional,
    classification,
    missingFactors: missing,
    knownFactors: known,
    eligibleForAutoQueue: blockers.length === 0,
    blockers,
  };
}

/** Marka ayarlarındaki ağırlık/eşikleri doğrular; geçersizse varsayılana döner. */
export function resolveScoring(settings: { scoreWeights?: Record<string, number>; scoreThresholds?: ScoreThresholds }) {
  const candidate = { ...DEFAULT_WEIGHTS, ...(settings.scoreWeights ?? {}) } as ScoreWeights;
  const custom = Boolean(settings.scoreWeights) && validateWeights(candidate).length === 0;
  return {
    weights: custom ? candidate : DEFAULT_WEIGHTS,
    thresholds: settings.scoreThresholds ?? DEFAULT_THRESHOLDS,
    customWeights: custom,
  };
}
