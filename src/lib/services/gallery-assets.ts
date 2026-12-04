import "server-only";
/** Galeri slotunun görselini üretir/getirir (önizleme ve export ortak). */
import { getStorage } from "@/lib/data";
import type { Repository } from "@/lib/data/repository";
import type { GallerySlotPlan } from "@/lib/domain/gallery";
import type { Product } from "@/lib/domain/types";
import { flatPreview, materialGuideCard, sampleGuideCard, sizeGuideCard } from "./gallery-cards";
import { loadListingContext, pickSourceArtwork } from "./listing-context";

export type GeneratedKind = NonNullable<GallerySlotPlan["generated"]>;
export const GENERATED_KINDS: GeneratedKind[] = ["FLAT", "SIZE_GUIDE", "MATERIAL_GUIDE", "SAMPLE_GUIDE"];

export async function renderGenerated(repo: Repository, product: Product, kind: GeneratedKind, ctx?: Awaited<ReturnType<typeof loadListingContext>>): Promise<Buffer> {
  const c = ctx ?? (await loadListingContext(repo, product));
  const card = { name: product.name, productType: product.productType, processingTimeDays: product.processingTimeDays };
  switch (kind) {
    case "FLAT": {
      const src = pickSourceArtwork(c.artwork, product.designVersion);
      if (!src) throw new Error("Kaynak desen yok.");
      return flatPreview(await (await getStorage()).get(src.storagePath), {
        productType: product.productType,
        repeatType: c.input.repeatType,
        repeatWidthIn: c.input.repeatWidthIn,
        repeatHeightIn: c.input.repeatHeightIn,
      });
    }
    case "SIZE_GUIDE":
      return sizeGuideCard(card, c.usedSizes);
    case "MATERIAL_GUIDE":
      return materialGuideCard(card, c.usedMaterials);
    case "SAMPLE_GUIDE":
      return sampleGuideCard(card, c.hasSample);
  }
}
