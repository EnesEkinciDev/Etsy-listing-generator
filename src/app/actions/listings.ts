"use server";
import { requireAnyModule } from "@/lib/auth/access";
/**
 * Listing & SEO Studio Server Action'ları (Faz 5).
 * Her düzenleme yeni bir ilan sürümü olarak saklanır; doğrulama raporu her
 * kayıtta yeniden hesaplanır. Etsy API bağlı değilken ilan LOCAL_DRAFT kalır.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit, getRepository } from "@/lib/data";
import type { Repository } from "@/lib/data/repository";
import { buildAltTexts, generateListing, validateListing, type ListingDraft } from "@/lib/domain/listing-engine";
import type { EtsyListing, ListingVersion } from "@/lib/domain/listing-records";
import { isFigureType } from "@/lib/domain/shops";
import { LIFECYCLE_STATUSES, type LifecycleStatus } from "@/lib/domain/types";
import { firstIssue, formObject, optText } from "@/lib/forms";
import { loadListingContext } from "@/lib/services/listing-context";
import type { ActionState } from "./products";

const paths = (productId: string) => {
  revalidatePath("/listings");
  revalidatePath(`/listings/${productId}`);
  revalidatePath(`/products/${productId}`);
};
const FIGURE_MSG = "Figür ilanları ürün sayfasındaki İlan sekmesinde hazırlanır.";
const idx = (s: LifecycleStatus) => LIFECYCLE_STATUSES.indexOf(s);

async function ensureListing(repo: Repository, productId: string): Promise<EtsyListing> {
  const [l] = await repo.list("etsyListings", { where: { productId }, limit: 1 });
  if (l) return l;
  const [created] = await repo.insert("etsyListings", [{ productId, etsyListingId: null, state: "LOCAL_DRAFT", currentVersion: 0, publishedAt: null, publishedBy: null }]);
  return created;
}

async function nextVersion(repo: Repository, listingId: string) {
  const [latest] = await repo.list("listingVersions", { where: { listingId }, limit: 1 });
  return (latest?.version ?? 0) + 1;
}

export async function generateListingAction(productId: string): Promise<ActionState> {
  await requireAnyModule("listings");
  const repo = await getRepository();
  const product = await repo.getProduct(productId);
  if (!product) return { error: "Ürün bulunamadı." };
  if (isFigureType(product.productType)) return { error: FIGURE_MSG };
  const ctx = await loadListingContext(repo, product);
  const gen = generateListing(ctx.input);
  const altTexts = buildAltTexts(ctx.input, ctx.gallery.map((g) => g.slot));
  const report = validateListing({ title: gen.title, tags: gen.tags, description: gen.description, altTexts, primaryKeyword: gen.primaryKeyword }, ctx.validationContext);
  const listing = await ensureListing(repo, productId);
  const version = await nextVersion(repo, listing.id);
  const [v] = await repo.insert("listingVersions", [
    {
      listingId: listing.id,
      version,
      designVersion: product.designVersion,
      title: gen.title,
      description: gen.description,
      primaryKeyword: gen.primaryKeyword,
      secondaryKeywords: gen.secondaryKeywords,
      tags: gen.tags,
      attributes: gen.attributes,
      altTexts,
      galleryPlan: ctx.gallery,
      validationReport: { valid: report.valid, issues: report.issues, checkedAt: new Date().toISOString() },
      status: report.valid ? "VALIDATED" : "DRAFT",
      category: gen.categoryRecommendations[0] ?? null,
      variations: gen.variationRecommendations,
      pinterest: gen.pinterest,
      seoStrategy: [...gen.seoStrategy, ...gen.notes.map((n) => `Not: ${n}`)],
      differentiation: gen.differentiation,
      personalization: gen.personalization,
      generator: "rules-v1",
      approvedAt: null,
    },
  ]);
  await repo.update("etsyListings", listing.id, { currentVersion: version });
  await audit("listing.generate", "listing_version", v.id, { productId, version, valid: report.valid, errors: report.issues.filter((i) => i.level === "error").length });
  paths(productId);
  return report.valid ? { ok: `İlan v${version} oluşturuldu ve doğrulandı.` } : { error: `İlan v${version} oluşturuldu; doğrulama hataları var.`, details: report.issues.filter((i) => i.level === "error").map((i) => i.message) };
}

const editSchema = z.object({
  title: z.string().trim().min(1, "Başlık gerekli.").max(140, "Başlık en fazla 140 karakter."),
  primaryKeyword: optText(100),
  tags: z.string().transform((s) => s.split(/[\n,]/).map((t) => t.trim().toLowerCase().replace(/\s+/g, " ")).filter(Boolean)),
  description: z.string().trim().min(1, "Açıklama gerekli.").max(20000),
  altTexts: z.string().transform((s) => s.split("\n").map((t) => t.trim())),
});

export async function saveListingAction(productId: string, versionId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("listings");
  const p = editSchema.safeParse(formObject(fd));
  if (!p.success) return { error: firstIssue(p.error) };
  const repo = await getRepository();
  const [product, base] = await Promise.all([repo.getProduct(productId), repo.get("listingVersions", versionId)]);
  if (!product || !base) return { error: "İlan bulunamadı." };
  if (isFigureType(product.productType)) return { error: FIGURE_MSG };
  const ctx = await loadListingContext(repo, product);
  const draft: ListingDraft = { title: p.data.title, tags: p.data.tags, description: p.data.description, altTexts: p.data.altTexts.filter(Boolean), primaryKeyword: p.data.primaryKeyword };
  const report = validateListing(draft, ctx.validationContext);
  if (p.data.tags.length > 13 || p.data.tags.some((t) => [...t].length > 20))
    return { error: "Tag kuralı: en fazla 13 tag, her biri en fazla 20 karakter.", details: report.issues.filter((i) => i.field === "tags").map((i) => i.message) };
  const version = await nextVersion(repo, base.listingId);
  const { id: _id, createdAt: _c, ...rest } = base as ListingVersion;
  void _id;
  void _c;
  const [v] = await repo.insert("listingVersions", [
    {
      ...rest,
      version,
      designVersion: product.designVersion,
      title: draft.title,
      description: draft.description,
      primaryKeyword: draft.primaryKeyword,
      tags: draft.tags,
      altTexts: draft.altTexts,
      galleryPlan: ctx.gallery,
      validationReport: { valid: report.valid, issues: report.issues, checkedAt: new Date().toISOString() },
      status: report.valid ? "VALIDATED" : "DRAFT",
      generator: "manual-edit",
      approvedAt: null,
    },
  ]);
  await repo.update("etsyListings", base.listingId, { currentVersion: version });
  await audit("listing.edit", "listing_version", v.id, { productId, version, from: base.version, valid: report.valid });
  paths(productId);
  return report.valid ? { ok: `Kaydedildi: v${version}, doğrulama geçti.` } : { error: `Kaydedildi (v${version}) ama doğrulama hataları var.`, details: report.issues.filter((i) => i.level === "error").map((i) => i.message) };
}

export async function approveListingAction(productId: string, versionId: string): Promise<ActionState> {
  await requireAnyModule("listings");
  const repo = await getRepository();
  const [product, v] = await Promise.all([repo.getProduct(productId), repo.get("listingVersions", versionId)]);
  if (!product || !v) return { error: "İlan bulunamadı." };
  if (isFigureType(product.productType)) return { error: FIGURE_MSG };
  // Onay anında güncel verilerle yeniden doğrula (malzeme doğrulaması değişmiş olabilir)
  const ctx = await loadListingContext(repo, product);
  const report = validateListing({ title: v.title, tags: v.tags, description: v.description, altTexts: v.altTexts, primaryKeyword: v.primaryKeyword }, ctx.validationContext);
  if (!report.valid) {
    await repo.update("listingVersions", v.id, { validationReport: { valid: false, issues: report.issues, checkedAt: new Date().toISOString() }, status: "DRAFT" });
    paths(productId);
    return { error: "İlan onaylanamaz: doğrulama hataları var.", details: report.issues.filter((i) => i.level === "error").map((i) => i.message) };
  }
  if (v.designVersion !== product.designVersion) return { error: `Bu ilan Design v${v.designVersion} için; ürün şu an v${product.designVersion}. Yeniden oluşturun.` };
  await repo.update("listingVersions", v.id, { status: "APPROVED", approvedAt: new Date().toISOString(), validationReport: { valid: true, issues: report.issues, checkedAt: new Date().toISOString() } });
  if (idx(product.status) < idx("LISTING_GENERATED") && idx(product.status) >= idx("DESIGN_APPROVED")) await repo.updateProduct(productId, { status: "LISTING_GENERATED" });
  await audit("listing.approve", "listing_version", v.id, { productId, version: v.version });
  paths(productId);
  return { ok: `İlan v${v.version} onaylandı. Export paketini indirebilirsiniz; Etsy'ye yükleme sizin onayınızla ve elle yapılır.` };
}
