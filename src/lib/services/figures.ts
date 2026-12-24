import "server-only";
import type { Repository } from "@/lib/data/repository";
import {
  buildFigureListingDraft,
  checkFigureReadiness,
  figureSettingsOf,
  priceFigureVariants,
  type FigureFinish,
  type FigureListingDraft,
  type ListingContext,
} from "@/lib/domain/figures";
import { resolveVariant } from "@/lib/domain/figure-pricing";
import { usageCost } from "@/lib/domain/figure-materials";
import { mergeFigureAiListing, type FigureListingAi } from "@/lib/domain/figure-listing-ai";
import { validateTags, validateTitle } from "@/lib/domain/etsy-validation";
import { findUnverifiedClaims } from "@/lib/domain/readiness";
import type { Product } from "@/lib/domain/types";

/**
 * Bir figür ürününün tüm türetilmiş görünümü: maliyet/fiyat satırları, ilan
 * taslağı ve yayına hazırlık. Ürün sayfası ve durum geçişi aynı
 * hesaplamayı kullanır.
 */
export async function figureReadiness(repo: Repository, product: Product) {
  const [specs, rawVariants, sizes, fees, brand, sizeCosts, materials, usages] = await Promise.all([
    repo.list("figureSpecs", { where: { productId: product.id }, limit: 1 }),
    repo.list("figureVariants", { where: { productId: product.id } }),
    repo.listSizes(),
    repo.getActiveFeeSchedule(),
    repo.getBrandSettings(),
    repo.list("figureSizeCosts", { limit: 10_000 }),
    repo.list("figureMaterials", { limit: 10_000 }),
    repo.list("figureMaterialUsage", { limit: 100_000 }),
  ]);
  const spec = specs[0] ?? null;
  const settings = figureSettingsOf(brand);
  const sizeById = new Map(sizes.map((s) => [s.id, s]));
  const resolved = new Map(
    rawVariants.map((v) => {
      const row = sizeCosts.find((c) => c.sizeId === v.sizeId && c.finish === v.finish) ?? null;
      const usage = usageCost(usages.filter((u) => u.sizeId === v.sizeId && u.finish === v.finish), materials);
      return [v.id, resolveVariant(v, row, usage, settings, sizeById.get(v.sizeId)?.heightIn ?? null)] as const;
    }),
  );
  // Boş fiyat/kargo alanları Fiyat & maliyet tablosundan doldurulmuş hâli; düzenleme formu rawVariants kullanır.
  const variants = rawVariants.map((v) => resolved.get(v.id)!.variant);
  const active = variants.filter((v) => v.active);
  const sorted = [...active].sort(
    (a, b) => (sizeById.get(a.sizeId)?.heightIn ?? 0) - (sizeById.get(b.sizeId)?.heightIn ?? 0) || a.finish.localeCompare(b.finish),
  );
  const pricing = priceFigureVariants(
    sorted.map((v) => {
      const s = sizeById.get(v.sizeId);
      return { variant: v, label: `${s?.label ?? "?"} · ${v.finish === "PAINTED" ? "Painted" : "Unpainted"}`, heightIn: s?.heightIn ?? null, unitCost: resolved.get(v.id)!.unitCost };
    }),
    fees,
    { minMarginPct: brand.minMarginPct, targetMarginPct: brand.targetMarginPct },
    settings,
  );
  const usedSizes = [...new Set(active.map((v) => v.sizeId))].map((id) => sizeById.get(id)).filter((s) => s !== undefined);
  const finishes = (["UNPAINTED", "PAINTED"] as FigureFinish[]).filter((f) => active.some((v) => v.finish === f));
  const listingContext: ListingContext | null = spec
    ? { product, spec, sizes: usedSizes.map((s) => ({ label: s.label, heightIn: s.heightIn ?? s.widthIn })), finishes, settings, shopName: brand.etsyShopName || null }
    : null;
  const templateListing = listingContext ? buildFigureListingDraft(listingContext) : null;
  // Son AI üretimi varsa başlık, etiketler ve giriş paragrafı ondan; diğer bölümler her zaman güncel şablondan.
  const ai = templateListing ? await latestFigureAi(repo, product.id) : null;
  const listing = templateListing && ai ? withAiProblems(templateListing, mergeFigureAiListing(templateListing, ai)) : templateListing;
  const readiness = checkFigureReadiness({
    spec,
    pricing,
    sizes: usedSizes.map((s) => ({ label: s.label, verification: s.verification })),
    listing,
  });
  return { spec, variants, rawVariants, resolved, sizes, fees, brand, settings, pricing, listing, templateListing, ai, listingContext, readiness };
}

async function latestFigureAi(repo: Repository, productId: string): Promise<FigureListingAi | null> {
  try {
    const [row] = await repo.list("figureListingAi", { where: { productId }, limit: 1 });
    return row ?? null;
  } catch {
    return null; // migration henüz uygulanmadı
  }
}

/** AI birleşiminden sonra başlık/etiket/iddia kontrollerini yeniden yapar (şablon sorunları yerine). */
function withAiProblems(template: FigureListingDraft, l: FigureListingDraft): FigureListingDraft {
  const templateTitle = new Set(validateTitle(template.title).problems);
  const problems = l.problems.filter((p) => !templateTitle.has(p) && !/^(Etiket sorunları|Doğrulanmamış iddialar)/.test(p) && !/etiket hakkı boş/.test(p));
  problems.unshift(...validateTitle(l.title).problems);
  const tv = validateTags(l.tags);
  if (tv.issues.length) problems.push(`Etiket sorunları: ${tv.issues.map((i) => `${i.tag} (${i.problem})`).join(", ")}`);
  const claims = findUnverifiedClaims(`${l.title}\n${l.description}`, []);
  if (claims.length) problems.push(`Doğrulanmamış iddialar: ${claims.join(", ")}`);
  return { ...l, problems };
}
