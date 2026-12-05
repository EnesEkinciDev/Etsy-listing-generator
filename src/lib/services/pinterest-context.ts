import "server-only";
/**
 * Pinterest Marketing Studio için ürün bağlamı: ilan bağlamı + onaylı ilan
 * sürümü, Etsy ilan bağlantısı, onaylı mockup'lar, panolar ve mevcut pinler.
 */
import type { Repository } from "@/lib/data/repository";
import type { MockupAsset } from "@/lib/domain/mockup-records";
import { buildUtm, etsyListingUrl, etsyShopUrl, withUtm, type PinContentType, type PinCopyInput, type PinValidationContext, type PinterestContent } from "@/lib/domain/pinterest";
import type { Product } from "@/lib/domain/types";
import { loadListingContext } from "./listing-context";

/** Pin görseli adayları: güncel tasarım sürümünün onaylı mockup'ları, 2:3 olanlar önce. */
export function pinImageCandidates(mockups: MockupAsset[], designVersion: number): MockupAsset[] {
  const rank = (m: MockupAsset) => (m.format === "PORTRAIT_2_3" ? 0 : m.format === "SQUARE_1_1" ? 2 : 1) * 10 + (m.role === "PINTEREST" ? 0 : 1);
  return mockups.filter((m) => m.status === "APPROVED" && m.designVersion === designVersion).sort((a, b) => rank(a) - rank(b) || b.createdAt.localeCompare(a.createdAt));
}

export async function loadPinterestContext(repo: Repository, product: Product) {
  const [ctx, collections, brand, listings, boards, pins] = await Promise.all([
    loadListingContext(repo, product),
    repo.listCollections(),
    repo.getBrandSettings(),
    repo.list("etsyListings", { where: { productId: product.id }, limit: 1 }),
    repo.list("pinterestBoards", { limit: 500 }),
    repo.list("pinterestContent", { limit: 5000 }),
  ]);
  const listing = listings[0] ?? null;
  const versions = listing ? await repo.list("listingVersions", { where: { listingId: listing.id }, limit: 100 }) : [];
  const approvedListing = versions.find((v) => v.status === "APPROVED" && v.designVersion === product.designVersion) ?? null;
  const images = pinImageCandidates(ctx.mockups, product.designVersion);
  const collection = collections.find((c) => c.id === product.collectionId) ?? null;

  const copyInput = (season: string | null): PinCopyInput => ({
    productId: product.id,
    sku: product.sku,
    name: product.name,
    productType: product.productType,
    primaryKeyword: approvedListing?.primaryKeyword ?? ctx.input.primaryKeyword,
    secondaryKeywords: ctx.input.secondaryKeywords,
    targetRoom: ctx.input.targetRoom,
    designStyle: ctx.input.designStyle,
    motifs: ctx.input.motifs,
    paletteNames: ctx.input.paletteNames,
    collectionName: collection?.name ?? null,
    listingTags: approvedListing?.tags ?? [],
    hasSampleVariant: ctx.hasSample,
    season,
  });

  /** Hedef: Etsy ilanı (ID girildiyse), yoksa mağaza sayfası; her ikisi de yoksa null. */
  const baseUrl = listing?.etsyListingId ? etsyListingUrl(listing.etsyListingId) : brand.etsyShopName ? etsyShopUrl(brand.etsyShopName) : null;
  const destination = (type: PinContentType, variant: number) => {
    const utm = buildUtm({ sku: product.sku, contentType: type, variant });
    return { utm, url: baseUrl ? withUtm(baseUrl, utm) : null };
  };

  const productPins = pins.filter((p) => p.productId === product.id);
  const validationContext = (p: Pick<PinterestContent, "mockupAssetId">): PinValidationContext => {
    const img = p.mockupAssetId ? ctx.mockups.find((m) => m.id === p.mockupAssetId) : null;
    return {
      productType: product.productType,
      approvedClaims: ctx.claims,
      competitorNames: ctx.input.competitorNames,
      image: img ? { status: img.status, format: img.format, designVersion: img.designVersion, aiRoom: img.aiRoom } : null,
      currentDesignVersion: product.designVersion,
    };
  };

  return { ctx, brand, listing, approvedListing, images, collection, boards, pins, productPins, copyInput, baseUrl, destination, validationContext };
}
