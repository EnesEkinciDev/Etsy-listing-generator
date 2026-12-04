/**
 * Pricing & Profitability Engine (spec §22).
 *
 * - Her material × size varyasyonu ayrı hesaplanır (bkz. priceVariants).
 * - Ücret oranları sabit kodlanmaz; FeeSchedule üzerinden gelir ve doğrulama
 *   durumu (verification) sonuçla birlikte taşınır.
 * - Negatif katkı kârı tespit edilir; böyle bir varyasyon satışa hazır sayılmaz.
 * - Sahte referans fiyat üretilmez: promosyon fiyatı, minimum marjı koruyan
 *   gerçek bir indirimden türetilir.
 */
import type { FeeSchedule } from "./types";

export interface PricingInput {
  /** Müşterinin gördüğü ürün fiyatı (indirim öncesi). */
  price: number;
  /** Müşteriden alınan kargo ücreti (ücretsiz kargo ise 0). */
  shippingCharged: number;
  productionCost: number;
  shippingCost: number;
  /** 0–1, uygulanan indirim. */
  discountPct?: number;
  /** Sipariş başına ortalama Etsy Ads maliyeti. */
  etsyAdsCostPerOrder?: number;
  /** Bu satış Offsite Ads kaynaklı varsayılıyorsa true. */
  offsiteAdsApplies?: boolean;
  /** Satıcının ödediği vergiler (sipariş başına). */
  sellerPaidTaxes?: number;
  /**
   * Alıcıdan tahsil edilen ortalama satış vergisi oranı (0–1). Etsy ABD'de vergiyi
   * kendisi tahsil eder; satıcıya maliyeti yalnızca vergi tutarı üzerinden alınan
   * ödeme işlem ücretidir. Bilinmiyorsa boş bırakılır (uyarı üretilir).
   */
  buyerSalesTaxPct?: number | null;
  /** Para birimi dönüşümü gerekiyorsa true. */
  currencyConversionApplies?: boolean;
  /** Diğer operasyonel değişken maliyetler (ambalaj vb.). */
  otherCosts?: number;
}

export interface CostBreakdown {
  netSalesRevenue: number;
  productionCost: number;
  shippingCost: number;
  listingFee: number;
  transactionFee: number;
  paymentProcessingFee: number;
  regulatoryFee: number;
  currencyConversionFee: number;
  offsiteAdsFee: number;
  etsyAdsCost: number;
  sellerPaidTaxes: number;
  refundReserve: number;
  otherCosts: number;
  totalVariableCosts: number;
  contributionProfit: number;
  /** Yüzde; gelir 0 ise null. */
  contributionMarginPct: number | null;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

function assertNonNegative(name: string, v: number | undefined) {
  if (v !== undefined && (!Number.isFinite(v) || v < 0)) throw new Error(`${name} negatif veya geçersiz olamaz.`);
}

export function computeContribution(input: PricingInput, fees: FeeSchedule): CostBreakdown {
  assertNonNegative("Fiyat", input.price);
  assertNonNegative("Kargo ücreti", input.shippingCharged);
  assertNonNegative("Üretim maliyeti", input.productionCost);
  assertNonNegative("Kargo maliyeti", input.shippingCost);
  const discount = input.discountPct ?? 0;
  if (discount < 0 || discount >= 1) throw new Error("İndirim oranı 0 ile 1 arasında olmalı.");

  const itemRevenue = input.price * (1 - discount);
  const netSalesRevenue = itemRevenue + input.shippingCharged;

  // Etsy işlem ücreti ürün fiyatı + kargo üzerinden alınır (oran FeeSchedule'dan).
  const transactionFee = netSalesRevenue * fees.transactionFeePct;
  const taxRate = fees.processingIncludesSalesTax ? (input.buyerSalesTaxPct ?? 0) : 0;
  if (taxRate < 0 || taxRate > 0.5) throw new Error("Satış vergisi oranı 0 ile 0.5 arasında olmalı.");
  // Ödeme işlem ücreti: ürün + kargo + (ABD'de) alıcının ödediği satış vergisi üzerinden.
  const paymentProcessingFee = netSalesRevenue * (1 + taxRate) * fees.paymentProcessingPct + fees.paymentProcessingFixed;
  const regulatoryFee = netSalesRevenue * fees.regulatoryFeePct;
  const currencyConversionFee = input.currencyConversionApplies ? netSalesRevenue * fees.currencyConversionPct : 0;
  const offsiteRaw = input.offsiteAdsApplies ? netSalesRevenue * fees.offsiteAdsPct : 0;
  const offsiteAdsFee = fees.offsiteAdsCap === null ? offsiteRaw : Math.min(offsiteRaw, fees.offsiteAdsCap);
  const refundReserve = netSalesRevenue * fees.refundReservePct;
  const etsyAdsCost = input.etsyAdsCostPerOrder ?? 0;
  const sellerPaidTaxes = input.sellerPaidTaxes ?? 0;
  const otherCosts = input.otherCosts ?? 0;

  const totalVariableCosts =
    input.productionCost +
    input.shippingCost +
    fees.listingFee +
    transactionFee +
    paymentProcessingFee +
    regulatoryFee +
    currencyConversionFee +
    offsiteAdsFee +
    etsyAdsCost +
    sellerPaidTaxes +
    refundReserve +
    otherCosts;

  const contributionProfit = netSalesRevenue - totalVariableCosts;
  return {
    netSalesRevenue: r2(netSalesRevenue),
    productionCost: r2(input.productionCost),
    shippingCost: r2(input.shippingCost),
    listingFee: r2(fees.listingFee),
    transactionFee: r2(transactionFee),
    paymentProcessingFee: r2(paymentProcessingFee),
    regulatoryFee: r2(regulatoryFee),
    currencyConversionFee: r2(currencyConversionFee),
    offsiteAdsFee: r2(offsiteAdsFee),
    etsyAdsCost: r2(etsyAdsCost),
    sellerPaidTaxes: r2(sellerPaidTaxes),
    refundReserve: r2(refundReserve),
    otherCosts: r2(otherCosts),
    totalVariableCosts: r2(totalVariableCosts),
    contributionProfit: r2(contributionProfit),
    contributionMarginPct: netSalesRevenue > 0 ? r2((contributionProfit / netSalesRevenue) * 100) : null,
  };
}

/**
 * Kâr ve gelir fiyatın doğrusal fonksiyonlarıdır. İstenen marjı (m) veren fiyatı
 * kapalı formda çözer: profit(P) = m × revenue(P).
 * Çözüm yoksa (ör. değişken ücretler marjı imkânsız kılıyorsa) null döner.
 */
/**
 * Hedef katkı marjına ulaşan en düşük fiyat. Offsite Ads üst sınırı gibi
 * doğrusal olmayan ücretler nedeniyle ikili arama kullanılır (marj fiyatla artar).
 * Ulaşılamıyorsa null.
 */
export function priceForMargin(base: Omit<PricingInput, "price">, fees: FeeSchedule, marginPct: number): number | null {
  const m = marginPct / 100;
  // Yuvarlanmamış kâr/gelir ile çalış (computeContribution 2 haneye yuvarlar).
  const ok = (p: number) => {
    const c = computeContribution({ ...base, price: p }, fees);
    return c.netSalesRevenue > 0 && c.contributionProfit >= m * c.netSalesRevenue - 1e-9;
  };
  const MAX = 100_000;
  if (!ok(MAX)) return null;
  if (ok(0)) return 0;
  let lo = 0;
  let hi = MAX;
  while (hi - lo > 0.001) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) hi = mid;
    else lo = mid;
  }
  // Kuruşa yukarı yuvarla ve koşulu sağladığını garanti et.
  let p = Math.ceil(hi * 100) / 100;
  while (!ok(p)) p = Math.round((p + 0.01) * 100) / 100;
  return p;
}

/** Fiyatı yukarı doğru x.99 / x.95 gibi bir bitişe yuvarlar (asla aşağı değil). */
export function roundUpToEnding(price: number, ending = 0.99): number {
  const whole = Math.floor(price);
  let candidate = whole + ending;
  if (candidate < price - 1e-9) candidate += 1;
  return Math.round(candidate * 100) / 100;
}

export interface PriceRecommendation {
  breakdownAtCurrentPrice: CostBreakdown | null;
  breakEvenPrice: number | null;
  minimumAcceptablePrice: number | null;
  targetMarginPrice: number | null;
  /** Rakip verisi olmadan hesaplanmaz. */
  competitivePrice: number | null;
  recommendedRegularPrice: number | null;
  /** Önerilen normal fiyattan, minimum marjı koruyan en derin indirim. */
  recommendedPromotionalPrice: number | null;
  maxSafeDiscountPct: number | null;
  customerFacingPrice: number | null;
  negativeContribution: boolean;
  belowMinimumMargin: boolean;
  readyForSale: boolean;
  warnings: string[];
}

export interface RecommendationOptions {
  minMarginPct: number;
  targetMarginPct: number;
  competitorMedianPrice?: number | null;
}

export function recommendPrice(
  base: Omit<PricingInput, "price"> & { price?: number | null },
  fees: FeeSchedule,
  opts: RecommendationOptions,
): PriceRecommendation {
  const warnings: string[] = [];
  if (opts.minMarginPct > opts.targetMarginPct) warnings.push("Minimum marj hedef marjdan büyük olamaz.");
  if (fees.verification !== "VERIFIED")
    warnings.push("Ücret tablosu doğrulanmadı; sonuçlar geçicidir. Etsy ücretlerini resmi kaynaktan doğrulayın.");

  const { price, ...rest } = base;
  const breakEvenPrice = priceForMargin(rest, fees, 0);
  const minimumAcceptablePrice = priceForMargin(rest, fees, opts.minMarginPct);
  const targetMarginPrice = priceForMargin(rest, fees, opts.targetMarginPct);
  const recommendedRegularPrice = targetMarginPrice === null ? null : roundUpToEnding(targetMarginPrice);

  let recommendedPromotionalPrice: number | null = null;
  let maxSafeDiscountPct: number | null = null;
  if (recommendedRegularPrice !== null && minimumAcceptablePrice !== null) {
    // İndirimli fiyat minimum kabul edilebilir fiyatın altına düşmemeli.
    const d = 1 - minimumAcceptablePrice / recommendedRegularPrice;
    maxSafeDiscountPct = d > 0 ? Math.floor(d * 100) : 0;
    recommendedPromotionalPrice =
      maxSafeDiscountPct > 0 ? r2(recommendedRegularPrice * (1 - maxSafeDiscountPct / 100)) : null;
  }

  const competitivePrice = opts.competitorMedianPrice ?? null;
  if (competitivePrice === null) warnings.push("Rakip fiyat verisi yok; rekabetçi fiyat hesaplanmadı.");
  if (fees.processingIncludesSalesTax && (base.buyerSalesTaxPct === undefined || base.buyerSalesTaxPct === null))
    warnings.push("Alıcı satış vergisi oranı girilmedi; vergi tutarı üzerinden alınan ödeme işlem ücreti hesaba katılmadı.");

  let breakdownAtCurrentPrice: CostBreakdown | null = null;
  let negativeContribution = false;
  let belowMinimumMargin = false;
  if (price !== undefined && price !== null) {
    breakdownAtCurrentPrice = computeContribution({ ...rest, price }, fees);
    negativeContribution = breakdownAtCurrentPrice.contributionProfit < 0;
    belowMinimumMargin =
      breakdownAtCurrentPrice.contributionMarginPct === null ||
      breakdownAtCurrentPrice.contributionMarginPct < opts.minMarginPct;
    if (negativeContribution) warnings.push("Mevcut fiyatta katkı kârı NEGATİF.");
    else if (belowMinimumMargin) warnings.push("Mevcut fiyat minimum marjın altında.");
  } else {
    warnings.push("Müşteri fiyatı girilmedi.");
  }

  return {
    breakdownAtCurrentPrice,
    breakEvenPrice,
    minimumAcceptablePrice,
    targetMarginPrice,
    competitivePrice,
    recommendedRegularPrice,
    recommendedPromotionalPrice,
    maxSafeDiscountPct,
    customerFacingPrice: price ?? null,
    negativeContribution,
    belowMinimumMargin,
    readyForSale: breakdownAtCurrentPrice !== null && !negativeContribution && !belowMinimumMargin,
    warnings,
  };
}

export interface VariantCostRow {
  variantId: string;
  label: string;
  price: number | null;
  productionCost: number | null;
  shippingCost: number | null;
  shippingCharged?: number;
}

export interface VariantPricingRow {
  variantId: string;
  label: string;
  status: "OK" | "MISSING_COST" | "NEGATIVE" | "BELOW_MIN_MARGIN" | "NO_PRICE";
  recommendation: PriceRecommendation | null;
}

/** Her varyasyonu bağımsız fiyatlandırır. Maliyeti eksik olan varyasyon tahminle doldurulmaz. */
export function priceVariants(rows: VariantCostRow[], fees: FeeSchedule, opts: RecommendationOptions): VariantPricingRow[] {
  return rows.map((row) => {
    if (row.productionCost === null || row.shippingCost === null) {
      return { variantId: row.variantId, label: row.label, status: "MISSING_COST", recommendation: null };
    }
    const rec = recommendPrice(
      {
        price: row.price,
        productionCost: row.productionCost,
        shippingCost: row.shippingCost,
        shippingCharged: row.shippingCharged ?? 0,
      },
      fees,
      opts,
    );
    const status: VariantPricingRow["status"] =
      row.price === null ? "NO_PRICE" : rec.negativeContribution ? "NEGATIVE" : rec.belowMinimumMargin ? "BELOW_MIN_MARGIN" : "OK";
    return { variantId: row.variantId, label: row.label, status, recommendation: rec };
  });
}
