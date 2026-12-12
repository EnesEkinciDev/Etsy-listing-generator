"use server";
import { requireAnyModule } from "@/lib/auth/access";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit, getRepository } from "@/lib/data";
import { validateWeights } from "@/lib/domain/scoring";
import { SIZE_KINDS, VERIFICATION_STATUSES } from "@/lib/domain/types";
import type { ActionState } from "./products";

const pct = z.coerce.number().min(0).max(100);

const brandSchema = z
  .object({
    brandName: z.string().trim().min(2).max(100),
    etsyShopName: z.string().trim().min(2).max(60),
    positioning: z.string().trim().max(500),
    dailyOrderTarget: z.coerce.number().min(0).max(1000),
    minMarginPct: pct,
    targetMarginPct: pct,
    panelWidthIn: z.coerce.number().positive(),
    masterRepeatWidthIn: z.coerce.number().positive(),
    masterRepeatHeightIn: z.coerce.number().positive(),
    workingTargetsVerification: z.enum(VERIFICATION_STATUSES),
  })
  .refine((v) => v.minMarginPct <= v.targetMarginPct, { message: "Minimum marj hedef marjdan büyük olamaz.", path: ["minMarginPct"] });

export async function saveBrandAction(_: ActionState, formData: FormData): Promise<ActionState> {
  await requireAnyModule("settings");
  const parsed = brandSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  const repo = await getRepository();
  const current = await repo.getBrandSettings();
  await repo.updateBrandSettings({
    ...current,
    brandName: v.brandName,
    etsyShopName: v.etsyShopName,
    positioning: v.positioning,
    dailyOrderTarget: v.dailyOrderTarget,
    minMarginPct: v.minMarginPct,
    targetMarginPct: v.targetMarginPct,
    workingTargets: {
      panelWidthIn: v.panelWidthIn,
      masterRepeatWidthIn: v.masterRepeatWidthIn,
      masterRepeatHeightIn: v.masterRepeatHeightIn,
      verification: v.workingTargetsVerification,
    },
  });
  await audit("settings.brand", "brand_settings", null, { fields: Object.keys(v) });
  revalidatePath("/settings");
  return { ok: "Marka ayarları kaydedildi." };
}

const ratio = z.coerce.number().min(0).max(100).transform((v) => v / 100);
const feeSchema = z.object({
  name: z.string().trim().min(2).max(80),
  shopCountry: z.string().trim().length(2),
  listingFee: z.coerce.number().min(0),
  transactionFeePct: ratio,
  paymentProcessingPct: ratio,
  paymentProcessingFixed: z.coerce.number().min(0),
  regulatoryFeePct: ratio,
  currencyConversionPct: ratio,
  offsiteAdsPct: ratio,
  offsiteAdsCap: z.union([z.literal(""), z.coerce.number().min(0)]).transform((v) => (v === "" ? null : v)),
  processingIncludesSalesTax: z.literal("on").optional().transform((v) => v === "on"),
  refundReservePct: ratio,
  verification: z.enum(VERIFICATION_STATUSES),
  source: z.string().trim().max(300),
});

export async function saveFeeScheduleAction(_: ActionState, formData: FormData): Promise<ActionState> {
  await requireAnyModule("settings");
  const parsed = feeSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: `${String(parsed.error.issues[0].path[0])}: ${parsed.error.issues[0].message}` };
  const v = parsed.data;
  if (v.verification === "VERIFIED" && !v.source) return { error: "Doğrulanmış olarak işaretlemek için kaynak (URL/belge) girin." };
  const repo = await getRepository();
  const { fromPlatform: _inherited, ...current } = await repo.getActiveFeeSchedule();
  void _inherited;
  await repo.saveFeeSchedule({
    ...current,
    ...v,
    currency: "USD",
    source: v.source || null,
    verifiedAt: v.verification === "VERIFIED" ? new Date().toISOString() : null,
  });
  // Kaydedilen tablo mağazanın kendisinindir: bundan sonra platform varsayılanı bu mağazaya yansımaz.
  const brand = await repo.getBrandSettings();
  if (brand.feeSource !== "OWN") await repo.updateBrandSettings({ ...brand, feeSource: "OWN" });
  await audit("settings.fees", "fee_schedule", current.id, { verification: v.verification, source: v.source });
  revalidatePath("/settings/production");
  return { ok: "Ücret tablosu kaydedildi. Bu mağaza artık kendi ücret tablosunu kullanıyor." };
}

const sizeSchema = z.object({
  id: z.string().optional(),
  kind: z.enum(SIZE_KINDS),
  label: z.string().trim().min(2).max(80),
  widthIn: z.coerce.number().positive("Genişlik pozitif olmalı."),
  heightIn: z.union([z.literal(""), z.coerce.number().positive()]).transform((v) => (v === "" ? null : v)),
  verification: z.enum(VERIFICATION_STATUSES),
  source: z.string().trim().max(200),
});

export async function saveSizeAction(_: ActionState, formData: FormData): Promise<ActionState> {
  await requireAnyModule("settings");
  const parsed = sizeSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  if (v.kind !== "PANEL" && v.kind !== "ROLL" && v.heightIn === null) return { error: "Numune ve mural ölçülerinde yükseklik zorunlu." };
  if (v.verification === "VERIFIED" && !v.source) return { error: "Doğrulanmış ölçü için kaynak girin." };
  const repo = await getRepository();
  const saved = await repo.saveSize({ ...v, id: v.id || undefined, source: v.source || null, active: true });
  await audit(v.id ? "size.update" : "size.create", "size", saved.id, { label: v.label, verification: v.verification });
  revalidatePath("/settings/production");
  return { ok: "Ölçü kaydedildi." };
}

const materialSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2).max(80),
  supplierMaterialId: z.string().trim().max(80),
  verification: z.enum(VERIFICATION_STATUSES),
  claims: z.string().trim().max(2000),
  documentRef: z.string().trim().max(300),
});

export async function saveMaterialAction(_: ActionState, formData: FormData): Promise<ActionState> {
  await requireAnyModule("settings");
  const parsed = materialSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  const claims = v.claims
    .split(",")
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);
  if (claims.length && !v.documentRef) return { error: "Malzeme iddiaları yalnızca bir teknik belgeye bağlanarak kaydedilebilir." };
  const repo = await getRepository();
  const saved = await repo.saveMaterial({
    id: v.id || undefined,
    name: v.name,
    supplierMaterialId: v.supplierMaterialId || null,
    description: null,
    verification: v.verification,
    claims: claims.map((claim) => ({ claim, documentRef: v.documentRef || null, verified: v.verification === "VERIFIED" })),
    active: true,
  });
  await audit(v.id ? "material.update" : "material.create", "material", saved.id, { verification: v.verification, claims });
  revalidatePath("/settings/production");
  return { ok: "Malzeme kaydedildi." };
}

// Faz 2'de Opportunity ekranında kullanılacak; ağırlık doğrulaması şimdiden hazır.
export async function validateWeightsAction(weights: Record<string, number>) {
  await requireAnyModule("settings");
  return validateWeights(weights as never);
}
