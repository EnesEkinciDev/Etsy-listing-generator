import "server-only";
/**
 * Listing Studio için ürün bağlamını toplar: brief, varyasyonlardaki
 * malzeme/ölçüler, rakip adları, ilgili keyword'ler, mockup'lar.
 */
import type { Repository } from "@/lib/data/repository";
import { buildGalleryPlan } from "@/lib/domain/gallery";
import { approvedClaims, type ListingInput } from "@/lib/domain/listing-engine";
import { briefFromProduct } from "@/lib/domain/prompt-engine";
import type { Product } from "@/lib/domain/types";

const words = (s: string) => s.toLowerCase().match(/[a-z]{4,}/g) ?? [];

export async function loadListingContext(repo: Repository, product: Product) {
  const [versions, variants, materials, sizes, competitors, keywords, mockups, artwork] = await Promise.all([
    repo.list("designVersions", { where: { productId: product.id, version: product.designVersion }, limit: 1 }),
    repo.listVariants(product.id),
    repo.listMaterials(),
    repo.listSizes(),
    repo.list("competitors", { limit: 1000 }),
    repo.list("keywords", { limit: 2000 }),
    repo.list("mockupAssets", { where: { productId: product.id }, limit: 200 }),
    repo.listArtwork(product.id),
  ]);
  const brief = versions[0]?.brief ?? briefFromProduct(product);
  const activeVariants = variants.filter((v) => v.active);
  const usedMaterials = materials.filter((m) => activeVariants.some((v) => v.materialId === m.id));
  const usedSizes = sizes.filter((s) => activeVariants.some((v) => v.sizeId === s.id));
  const hasSample = usedSizes.some((s) => s.kind === "SAMPLE");
  // Araştırma keyword'lerinden ürünle kelime paylaşanlar (alakasız yüksek hacimli ifade eklenmez)
  const own = new Set([...words(brief.primaryKeyword ?? ""), ...brief.motifs.flatMap(words), ...words(brief.designStyle ?? ""), ...words(brief.targetRoom ?? "")]);
  const research = keywords.filter((k) => k.market === product.targetMarket || k.market === "US").map((k) => k.phrase).filter((ph) => words(ph).some((w) => own.has(w)));

  const input: ListingInput = {
    productId: product.id,
    sku: product.sku,
    name: product.name,
    productType: product.productType,
    repeatType: brief.repeatType ?? product.repeatType,
    repeatWidthIn: brief.repeatWidthIn ?? product.repeatWidthIn,
    repeatHeightIn: brief.repeatHeightIn ?? product.repeatHeightIn,
    primaryKeyword: brief.primaryKeyword ?? product.primaryKeyword,
    secondaryKeywords: [],
    targetRoom: brief.targetRoom ?? product.targetRoom,
    designStyle: brief.designStyle ?? product.designStyle,
    motifs: brief.motifs,
    paletteNames: brief.palette.map((p) => p.name).filter((n): n is string => Boolean(n)),
    background: brief.background,
    physicalScale: brief.physicalScale,
    differentiationPoints: brief.differentiationPoints,
    materials: usedMaterials,
    sizes: usedSizes,
    processingTimeDays: product.processingTimeDays,
    competitorNames: competitors.map((c) => c.shopName),
    researchKeywords: research,
    hasSampleVariant: hasSample,
  };
  if (brief.sourceOpportunityId) {
    const opp = await repo.get("opportunities", brief.sourceOpportunityId);
    if (opp) input.secondaryKeywords = opp.secondaryKeywords;
  }
  const verifiedMaterials = usedMaterials.filter((m) => m.verification === "VERIFIED" && m.active);
  const verifiedSizes = usedSizes.filter((s) => s.verification === "VERIFIED" && s.active);
  const gallery = buildGalleryPlan({
    mockups,
    designVersion: product.designVersion,
    hasArtwork: artwork.some((a) => a.stage !== "ARCHIVED" && a.designVersion === product.designVersion),
    verifiedSizeCount: verifiedSizes.length,
    verifiedMaterialCount: verifiedMaterials.length,
    hasSampleOption: hasSample,
  });
  return {
    input,
    brief,
    usedMaterials,
    usedSizes,
    verifiedMaterials,
    verifiedSizes,
    hasSample,
    mockups,
    artwork,
    gallery,
    claims: approvedClaims(usedMaterials),
    validationContext: {
      productType: product.productType,
      approvedClaims: approvedClaims(usedMaterials),
      competitorNames: input.competitorNames,
      verifiedMaterialCount: verifiedMaterials.length,
      verifiedSizeCount: verifiedSizes.length,
    },
  };
}

/** Galeri/flat önizleme için kullanılacak kaynak: önce PRINT_APPROVED, yoksa güncel ORIGINAL. */
export function pickSourceArtwork<T extends { stage: string; designVersion: number }>(artwork: T[], designVersion: number): T | null {
  const cur = artwork.filter((a) => a.designVersion === designVersion && a.stage !== "ARCHIVED");
  return cur.find((a) => a.stage === "PRINT_APPROVED") ?? cur.find((a) => a.stage === "ORIGINAL") ?? null;
}
