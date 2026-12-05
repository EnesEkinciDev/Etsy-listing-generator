"use server";
import { requireAnyModule } from "@/lib/auth/access";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { getRepository } from "@/lib/data";
import { recommendPrice, type PriceRecommendation } from "@/lib/domain/pricing";

export interface PricingState {
  error?: string;
  result?: PriceRecommendation;
  /** Gönderilen değerler: form sıfırlandıktan sonra alanları yeniden doldurmak için. */
  values?: Record<string, string>;
  nonce?: number;
}

const n = z.coerce.number().min(0, "Negatif olamaz.");
const optN = z.union([z.literal(""), z.coerce.number().min(0)]).transform((v) => (v === "" ? null : v));

const schema = z.object({
  price: optN,
  productionCost: n,
  shippingCost: n,
  shippingCharged: n.default(0),
  discountPct: z.coerce.number().min(0).max(90).default(0),
  etsyAdsCostPerOrder: n.default(0),
  offsiteAdsApplies: z.literal("on").optional(),
  currencyConversionApplies: z.literal("on").optional(),
  otherCosts: n.default(0),
  buyerSalesTaxPct: z.union([z.literal(""), z.coerce.number().min(0).max(50)]).transform((v) => (v === "" ? null : v / 100)),
  competitorMedianPrice: optN,
});

export async function calculatePriceAction(_: PricingState, formData: FormData): Promise<PricingState> {
  await requireAnyModule("pricing");
  await requireUser();
  const values = Object.fromEntries([...formData.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;
  const nonce = Date.now();
  const parsed = schema.safeParse(values);
  if (!parsed.success) return { error: parsed.error.issues.map((i) => `${String(i.path[0])}: ${i.message}`).join(" · "), values, nonce };
  const v = parsed.data;
  const repo = await getRepository();
  const [fees, brand] = await Promise.all([repo.getActiveFeeSchedule(), repo.getBrandSettings()]);
  const result = recommendPrice(
    {
      price: v.price,
      productionCost: v.productionCost,
      shippingCost: v.shippingCost,
      shippingCharged: v.shippingCharged,
      discountPct: v.discountPct / 100,
      etsyAdsCostPerOrder: v.etsyAdsCostPerOrder,
      offsiteAdsApplies: Boolean(v.offsiteAdsApplies),
      currencyConversionApplies: Boolean(v.currencyConversionApplies),
      otherCosts: v.otherCosts,
      buyerSalesTaxPct: v.buyerSalesTaxPct,
    },
    fees,
    { minMarginPct: brand.minMarginPct, targetMarginPct: brand.targetMarginPct, competitorMedianPrice: v.competitorMedianPrice },
  );
  return { result, values, nonce };
}
