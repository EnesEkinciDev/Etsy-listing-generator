"use server";
import { requireAnyModule } from "@/lib/auth/access";
/**
 * Printseekers üretim kataloğu (spec §19). Doğrulanmış resmî bir Printseekers
 * API erişimi olmadığı için veriler manuel veya CSV ile girilir. Her satır
 * doğrulama durumu taşır; "Doğrulandı" için tarih + kaynak zorunludur.
 * Yeni teklif = yeni satır (fiyat geçmişi korunur).
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit, getRepository } from "@/lib/data";
import type { NewEntity } from "@/lib/data/entities";
import { firstIssue, formObject } from "@/lib/forms";
import { parseCsvRows, supplierCatalogSchema } from "@/lib/research-schemas";
import type { ActionState } from "./products";

type CatalogInput = z.infer<typeof supplierCatalogSchema>;

function toEntity(v: CatalogInput): NewEntity<"supplierCatalog"> {
  let specs: Record<string, unknown> = {};
  if (v.technicalSpecs) {
    try {
      const parsed = JSON.parse(v.technicalSpecs);
      specs = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : { text: v.technicalSpecs };
    } catch {
      specs = { text: v.technicalSpecs };
    }
  }
  if (v.supplierMaterialId) specs.supplierMaterialId = v.supplierMaterialId;
  return {
    supplier: v.supplier,
    supplierProductId: v.supplierProductId,
    materialId: v.materialId,
    productType: v.productType,
    width: v.width,
    height: v.height,
    unit: v.unit,
    productionCost: v.productionCost,
    currency: v.currency,
    shippingCost: v.shippingCost,
    destinationCountry: v.destinationCountry,
    processingTimeDays: v.processingTimeDays,
    shippingTimeDays: v.shippingTimeDays,
    productionFacility: v.productionFacility,
    technicalSpecs: specs,
    colorProfileRequirement: v.colorProfileRequirement,
    minimumDpi: v.minimumDpi,
    materialDocumentationUrl: v.materialDocumentationUrl,
    certifications: v.certifications,
    installationInstructions: v.installationInstructions,
    returnRestrictions: v.returnRestrictions,
    lastVerifiedAt: v.lastVerifiedAt,
    verificationSource: v.verificationSource,
    verification: v.verification,
    notes: v.notes,
    validFrom: new Date().toISOString(),
  };
}

export async function addCatalogItemAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("production");
  const p = supplierCatalogSchema.safeParse(formObject(fd));
  if (!p.success) return { error: firstIssue(p.error) };
  try {
    const repo = await getRepository();
    if (p.data.materialId && !(await repo.listMaterials()).some((m) => m.id === p.data.materialId)) return { error: "Malzeme bulunamadı." };
    const [row] = await repo.insert("supplierCatalog", [toEntity(p.data)]);
    await audit("catalog.create", "supplier_catalog", row.id, { supplier: row.supplier, productType: row.productType, verification: row.verification });
  } catch (e) {
    return { error: (e as Error).message };
  }
  revalidatePath("/production");
  return { ok: "Katalog satırı eklendi." };
}

export async function importCatalogCsvAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("production");
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "CSV dosyası seçin." };
  if (file.size > 10 * 1024 * 1024) return { error: "CSV 10 MB sınırını aşıyor." };
  const { rows, errors } = parseCsvRows(await file.text(), supplierCatalogSchema, 2000);
  if (errors.length) return { error: `${errors.length} satır hatalı; hiçbir satır içe aktarılmadı.`, details: errors.slice(0, 10) };
  try {
    const repo = await getRepository();
    const inserted = await repo.insert("supplierCatalog", rows.map(toEntity));
    await audit("import.supplier_catalog", "supplier_catalog", null, { rows: inserted.length });
    revalidatePath("/production");
    return { ok: `${inserted.length} katalog satırı içe aktarıldı.` };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

const verifySchema = z.object({
  verificationSource: z.string().trim().min(3, "Doğrulama kaynağını yazın (ör. Printseekers e-postası 2026-12-04).").max(300),
  lastVerifiedAt: z
    .string()
    .refine((s) => !Number.isNaN(Date.parse(s)), "Tarih geçersiz.")
    .transform((s) => new Date(s).toISOString()),
});

export async function verifyCatalogItemAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("production");
  const p = verifySchema.safeParse(formObject(fd));
  if (!p.success) return { error: firstIssue(p.error) };
  const repo = await getRepository();
  if (!(await repo.get("supplierCatalog", id))) return { error: "Katalog satırı bulunamadı." };
  await repo.update("supplierCatalog", id, { verification: "VERIFIED", ...p.data });
  await audit("catalog.verify", "supplier_catalog", id, { source: p.data.verificationSource });
  revalidatePath("/production");
  return { ok: "Doğrulandı olarak işaretlendi." };
}

export async function deleteCatalogItemAction(id: string) {
  await requireAnyModule("production");
  const repo = await getRepository();
  await repo.remove("supplierCatalog", id);
  await audit("catalog.delete", "supplier_catalog", id);
  revalidatePath("/production");
}
