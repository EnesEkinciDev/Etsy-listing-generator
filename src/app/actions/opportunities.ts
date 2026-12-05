"use server";
import { requireAnyModule } from "@/lib/auth/access";
/**
 * Product Opportunity Engine (spec §11). Skor, kayıtlı kanıtlara dayanan
 * faktör girdileriyle hesaplanır; eksik faktör sıfır sayılmaz. Her hesaplama
 * ayrı kayıt olarak saklanır (backtesting için geçmiş korunur).
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit, getRepository } from "@/lib/data";
import { getActiveShop } from "@/lib/data/shops";
import { isFigureType, productTypesFor } from "@/lib/domain/shops";
import { briefFromProduct } from "@/lib/domain/prompt-engine";
import type { EvidenceRef, StoredFactorInput } from "@/lib/domain/research";
import { computeOpportunity, FACTOR_LABELS, OPPORTUNITY_FACTORS, resolveScoring, validateWeights, type OpportunityFactor, type ScoreWeights } from "@/lib/domain/scoring";
import { firstIssue, formObject, optConfidence, optNumber } from "@/lib/forms";
import { opportunitySchema, parsePalette } from "@/lib/research-schemas";
import type { ActionState } from "./products";

function toRecord(v: z.infer<typeof opportunitySchema>) {
  const evidence: EvidenceRef[] = [
    ...v.evidenceIds.map((id) => ({ type: "market_research" as const, id })),
    ...v.keywordIds.map((id) => ({ type: "keyword" as const, id })),
    ...v.pinterestIds.map((id) => ({ type: "pinterest_trend" as const, id })),
    ...v.listingIds.map((id) => ({ type: "competitor_listing" as const, id })),
  ];
  return {
    concept: v.concept,
    productType: v.productType,
    targetCustomer: v.targetCustomer,
    targetRoom: v.targetRoom,
    primaryKeyword: v.primaryKeyword,
    secondaryKeywords: v.secondaryKeywords,
    marketEvidence: evidence,
    competitorRefs: v.competitorRefs,
    demandIndicators: { summary: v.demandSummary },
    competitionIndicators: { summary: v.competitionSummary },
    recommendedPalette: v.recommendedPalette,
    mainMotifs: v.mainMotifs,
    differentiationStrategy: v.differentiationStrategy,
    pricingOpportunity: v.pricingOpportunity,
    productionRequirements: v.productionRequirements,
    riskFactors: v.riskFactors,
    recommendedNextAction: v.recommendedNextAction,
  };
}

/** Fırsatın ürün tipi etkin mağazanın iş modeline uymalı. */
async function typeError(t: string | null): Promise<string | null> {
  if (!t) return null;
  const shop = await getActiveShop();
  return productTypesFor(shop.businessType).includes(t as never) ? null : "Bu ürün tipi bu mağazanın iş modeline uymuyor.";
}

export async function createOpportunityAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("opportunities", "settings");
  const p = opportunitySchema.safeParse(formObject(fd));
  if (!p.success) return { error: firstIssue(p.error) };
  const te = await typeError(p.data.productType);
  if (te) return { error: te };
  const repo = await getRepository();
  const [row] = await repo.insert("opportunities", [{ ...toRecord(p.data), status: "OPEN", productId: null, origin: "REAL" }]);
  await audit("opportunity.create", "opportunity", row.id, { concept: row.concept, evidence: row.marketEvidence.length });
  revalidatePath("/opportunities");
  redirect(`/opportunities/${row.id}`);
}

export async function updateOpportunityAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("opportunities", "settings");
  const p = opportunitySchema.safeParse(formObject(fd));
  if (!p.success) return { error: firstIssue(p.error) };
  const te = await typeError(p.data.productType);
  if (te) return { error: te };
  const repo = await getRepository();
  const existing = await repo.get("opportunities", id);
  if (!existing) return { error: "Fırsat bulunamadı." };
  await repo.update("opportunities", id, { ...toRecord(p.data), status: existing.status === "CONVERTED" ? "CONVERTED" : p.data.status });
  await audit("opportunity.update", "opportunity", id, { evidence: p.data.evidenceIds.length + p.data.keywordIds.length + p.data.pinterestIds.length + p.data.listingIds.length });
  revalidatePath(`/opportunities/${id}`);
  revalidatePath("/opportunities");
  return { ok: "Kaydedildi." };
}

const factorValue = optNumber({ min: 0, max: 100, label: "Faktör değeri" });

export async function scoreOpportunityAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("opportunities", "settings");
  const raw = formObject(fd);
  const inputs: Partial<Record<OpportunityFactor, StoredFactorInput>> = {};
  const errors: string[] = [];
  for (const f of OPPORTUNITY_FACTORS) {
    const v = factorValue.safeParse(raw[`${f}_value`]);
    const c = optConfidence.safeParse(raw[`${f}_confidence`]);
    const src = typeof raw[`${f}_source`] === "string" ? (raw[`${f}_source`] as string).trim().slice(0, 500) : "";
    if (!v.success) errors.push(`${FACTOR_LABELS[f]}: ${v.error.issues[0].message}`);
    if (!c.success) errors.push(`${FACTOR_LABELS[f]}: ${c.error.issues[0].message}`);
    if (!v.success || !c.success || v.data === null) continue;
    if (!src) errors.push(`${FACTOR_LABELS[f]}: değer girildiyse kanıt/gerekçe de yazılmalı.`);
    inputs[f] = { value: v.data, confidence: c.data ?? 0.5, source: src || null };
  }
  if (errors.length) return { error: "Faktörleri kontrol edin.", details: errors };

  const repo = await getRepository();
  const opp = await repo.get("opportunities", id);
  if (!opp) return { error: "Fırsat bulunamadı." };
  const { weights, thresholds } = resolveScoring(await repo.getBrandSettings());
  const result = computeOpportunity(inputs, weights, thresholds);
  await repo.insert("opportunityScores", [
    {
      opportunityId: id,
      computedAt: new Date().toISOString(),
      weights,
      factorInputs: inputs,
      opportunityScore: result.opportunityScore,
      dataConfidence: result.dataConfidence,
      coveragePct: result.coveragePct,
      provisional: result.provisional,
      classification: result.classification,
      missingFactors: result.missingFactors,
    },
  ]);
  await repo.update("opportunities", id, {});
  if (opp.productId) await repo.updateProduct(opp.productId, { opportunityScore: result.opportunityScore, dataConfidence: result.dataConfidence });
  await audit("opportunity.score", "opportunity", id, { score: result.opportunityScore, confidence: result.dataConfidence, coverage: result.coveragePct, provisional: result.provisional });
  revalidatePath(`/opportunities/${id}`);
  revalidatePath("/opportunities");
  return {
    ok:
      result.opportunityScore === null
        ? "Hiç faktör girilmedi; skor hesaplanamadı (veri yok)."
        : `Skor ${result.opportunityScore} · veri güveni ${result.dataConfidence} · kapsam %${result.coveragePct}${result.provisional ? " (geçici)" : ""}`,
  };
}

export async function deleteOpportunityAction(id: string) {
  await requireAnyModule("opportunities", "settings");
  const repo = await getRepository();
  const opp = await repo.get("opportunities", id);
  if (!opp) return;
  if (opp.status === "CONVERTED") throw new Error("Ürüne dönüştürülmüş fırsat silinemez; arşivleyin.");
  await repo.remove("opportunities", id);
  await audit("opportunity.delete", "opportunity", id, { concept: opp.concept });
  revalidatePath("/opportunities");
  redirect("/opportunities");
}

/**
 * Fırsatı ürüne dönüştürür: ürün (DISCOVERED değil, skora göre RESEARCHED /
 * VALIDATED) + Design Version 1 brief'i oluşturur. Ürün adı ve tipi zorunlu.
 */
export async function convertOpportunityAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("opportunities", "settings");
  const name = String(fd.get("name") ?? "").trim();
  if (name.length < 2) return { error: "Ürün adı en az 2 karakter olmalı." };
  const repo = await getRepository();
  const opp = await repo.get("opportunities", id);
  if (!opp) return { error: "Fırsat bulunamadı." };
  if (opp.status === "CONVERTED" && opp.productId) return { error: "Bu fırsat zaten ürüne dönüştürüldü." };
  if (!opp.productType) return { error: "Önce fırsatın ürün tipini seçip kaydedin (seamless / mural / figür …)." };
  const te = await typeError(opp.productType);
  if (te) return { error: te };
  const figure = isFigureType(opp.productType);
  const [score] = await repo.list("opportunityScores", { where: { opportunityId: id }, limit: 1 });
  const validated = score && !score.provisional && (score.classification === "PRIORITY_CANDIDATE" || score.classification === "HIGH_POTENTIAL");
  const mural = opp.productType === "WALLPAPER_MURAL";
  const product = await repo.createProduct({
    name,
    productType: opp.productType,
    collectionId: null,
    repeatType: mural ? "NONE" : null,
    repeatWidthIn: null,
    repeatHeightIn: null,
    primaryKeyword: opp.primaryKeyword,
    targetRoom: opp.targetRoom,
    designStyle: null,
    targetMarket: "US",
    processingTimeDays: null,
    productionLocation: null,
    notes: `Fırsattan oluşturuldu: ${opp.concept}${figure && opp.riskFactors.length ? `\nRiskler: ${opp.riskFactors.join("; ")}` : ""}`,
    status: validated ? "VALIDATED" : "RESEARCHED",
    etsyListingId: null,
    opportunityScore: score?.opportunityScore ?? null,
    dataConfidence: score?.dataConfidence ?? null,
  });
  if (figure) {
    // Figürlerde desen brief'i yok: tasarım kaynağı / lisans / IP kimliği "belirtilmedi" ile başlar.
    await repo.insert("figureSpecs", [
      {
        productId: product.id,
        characterName: null,
        franchise: null,
        shopSection: null,
        designOrigin: "UNKNOWN",
        designerName: null,
        licenseName: null,
        licenseUrl: null,
        licenseVerification: "UNVERIFIED",
        licenseVerifiedAt: null,
        ipCategory: "UNKNOWN",
        ipHolder: null,
        photoKind: "NONE",
        matureContent: false,
        requiresAssembly: null,
        partCount: null,
        finishes: ["UNPAINTED", "PAINTED"],
        riskAcknowledgedAt: null,
        riskAcknowledgedBy: null,
        riskNote: null,
      },
    ]);
    await repo.update("opportunities", id, { status: "CONVERTED", productId: product.id });
    await audit("opportunity.convert", "opportunity", id, { productId: product.id, sku: product.sku, status: product.status });
    await audit("product.create", "product", product.id, { sku: product.sku, fromOpportunity: id });
    revalidatePath("/opportunities");
    revalidatePath("/products");
    redirect(`/products/${product.id}?tab=figure`);
  }
  const { palette } = parsePalette(opp.recommendedPalette.join(", "));
  await repo.insert("designVersions", [
    {
      productId: product.id,
      version: product.designVersion,
      brief: briefFromProduct(product, {
        motifs: opp.mainMotifs,
        palette,
        differentiationPoints: opp.differentiationStrategy ? [opp.differentiationStrategy] : [],
        productionRequirements: opp.productionRequirements,
        commercialObjective: opp.targetCustomer ? `Target customer: ${opp.targetCustomer}` : null,
        sourceOpportunityId: opp.id,
      }),
      prompt: null,
      negativePrompt: null,
      paletteId: null,
      layoutSpec: {},
      status: "DRAFT",
    },
  ]);
  await repo.update("opportunities", id, { status: "CONVERTED", productId: product.id });
  await audit("opportunity.convert", "opportunity", id, { productId: product.id, sku: product.sku, status: product.status });
  await audit("product.create", "product", product.id, { sku: product.sku, fromOpportunity: id });
  revalidatePath("/opportunities");
  revalidatePath("/products");
  redirect(`/design-studio/${product.id}`);
}

export async function saveScoreSettingsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("opportunities", "settings");
  const raw = formObject(fd);
  const weights = {} as ScoreWeights;
  for (const f of OPPORTUNITY_FACTORS) {
    const n = Number(raw[f]);
    weights[f] = Number.isFinite(n) ? n : NaN;
  }
  const errors = validateWeights(weights);
  const thr = z
    .object({ minConfidenceForAutoQueue: z.coerce.number().min(0).max(100), minCoverageForAutoQueue: z.coerce.number().min(0).max(100) })
    .safeParse(raw);
  if (!thr.success) errors.push("Eşikler 0–100 arasında olmalı.");
  if (errors.length || !thr.success) return { error: "Ayarlar kaydedilmedi.", details: errors };
  const repo = await getRepository();
  const brand = await repo.getBrandSettings();
  await repo.updateBrandSettings({ ...brand, scoreWeights: weights, scoreThresholds: thr.data });
  await audit("settings.score_weights", "brand_settings", null, { weights, thresholds: thr.data });
  revalidatePath("/settings/scoring");
  revalidatePath("/opportunities");
  return { ok: "Skor ağırlıkları kaydedildi. Yeni hesaplamalar bu ağırlıkları kullanır; eski skorlar kendi ağırlıklarıyla saklı kalır." };
}
