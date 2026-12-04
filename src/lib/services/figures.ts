import "server-only";
import type { Repository } from "@/lib/data/repository";
import {
  buildFigureListingDraft,
  checkFigureReadiness,
  figureSettingsOf,
  priceFigureVariants,
  type FigureFinish,
} from "@/lib/domain/figures";
import type { Product } from "@/lib/domain/types";

/**
 * Bir figür ürününün tüm türetilmiş görünümü: maliyet/fiyat satırları, ilan
 * taslağı, uygunluk ve yayına hazırlık. Ürün sayfası ve durum geçişi aynı
 * hesaplamayı kullanır.
 */
export async function figureReadiness(repo: Repository, product: Product) {
  const [specs, variants, sizes, fees, brand] = await Promise.all([
    repo.list("figureSpecs", { where: { productId: product.id }, limit: 1 }),
    repo.list("figureVariants", { where: { productId: product.id } }),
    repo.listSizes(),
    repo.getActiveFeeSchedule(),
    repo.getBrandSettings(),
  ]);
  const spec = specs[0] ?? null;
  const settings = figureSettingsOf(brand);
  const sizeById = new Map(sizes.map((s) => [s.id, s]));
  const active = variants.filter((v) => v.active);
  const sorted = [...active].sort(
    (a, b) => (sizeById.get(a.sizeId)?.heightIn ?? 0) - (sizeById.get(b.sizeId)?.heightIn ?? 0) || a.finish.localeCompare(b.finish),
  );
  const pricing = priceFigureVariants(
    sorted.map((v) => {
      const s = sizeById.get(v.sizeId);
      return { variant: v, label: `${s?.label ?? "?"} · ${v.finish === "PAINTED" ? "Painted" : "Unpainted"}`, heightIn: s?.heightIn ?? null };
    }),
    fees,
    { minMarginPct: brand.minMarginPct, targetMarginPct: brand.targetMarginPct },
    settings,
  );
  const usedSizes = [...new Set(active.map((v) => v.sizeId))].map((id) => sizeById.get(id)).filter((s) => s !== undefined);
  const finishes = (["UNPAINTED", "PAINTED"] as FigureFinish[]).filter((f) => active.some((v) => v.finish === f));
  const listing = spec
    ? buildFigureListingDraft({
        product,
        spec,
        sizes: usedSizes.map((s) => ({ label: s.label, heightIn: s.heightIn ?? s.widthIn })),
        finishes,
        settings,
      })
    : null;
  const readiness = checkFigureReadiness({
    spec,
    pricing,
    sizes: usedSizes.map((s) => ({ label: s.label, verification: s.verification })),
    listing,
  });
  return { spec, variants, sizes, fees, brand, settings, pricing, listing, readiness };
}
