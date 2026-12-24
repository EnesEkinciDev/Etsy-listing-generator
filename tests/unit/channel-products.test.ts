import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { LocalRepository } from "@/lib/data/local-repository";
import { channelProductOf } from "@/lib/services/channel-products";

vi.mock("server-only", () => ({}));

describe("Kanal ürünü × Fiyat & maliyet tablosu", () => {
  it("varyasyonda boş bırakılan fiyat, kargo ve maliyet tablodan gelir; ürüne özel fiyat öne geçer", async () => {
    const repo = new LocalRepository(mkdtempSync(path.join(tmpdir(), "vf-ch-")), { businessType: "FIGURE_3D", skuPrefix: "MD", shopName: "MinorDeitiesUS" });
    const product = await repo.createProduct({
      name: "Apollo",
      productType: "FIGURE",
      collectionId: null,
      repeatType: null,
      repeatWidthIn: null,
      repeatHeightIn: null,
      primaryKeyword: null,
      targetRoom: null,
      designStyle: null,
      targetMarket: "US",
      processingTimeDays: null,
      productionLocation: null,
      notes: null,
      status: "DISCOVERED",
      etsyListingId: null,
      opportunityScore: null,
      dataConfidence: null,
    });
    const [size] = await repo.listSizes();
    const cost = {
      sizeId: size.id,
      printMaterial: null,
      materialCost: 5,
      printCost: 3,
      prepCost: 2,
      paintCost: 10,
      packagingCost: 1,
      shippingCost: 12,
      otherCost: null,
      salePrice: 90,
      shippingCharged: 4,
      printHours: null,
      note: null,
    };
    await repo.insert("figureSizeCosts", [
      { ...cost, finish: "UNPAINTED" },
      { ...cost, finish: "PAINTED" },
    ]);
    const variant = {
      productId: product.id,
      sizeId: size.id,
      printMaterial: null,
      materialQty: null,
      printHours: null,
      prepHours: null,
      paintHours: null,
      extraCost: null,
      packagingCost: null,
      shippingCost: null,
      shippingCharged: null,
      currency: "USD",
      costSource: null,
      costVerifiedAt: null,
      active: true,
    };
    await repo.insert("figureVariants", [
      { ...variant, finish: "UNPAINTED", price: null },
      { ...variant, finish: "PAINTED", price: 140 },
    ]);

    const { variants } = await channelProductOf(repo, product);
    const byFinish = (finish: string) => variants.find((v) => v.values[1] === finish);
    expect(byFinish("Unpainted")).toMatchObject({ price: 90, unitCost: 11, shippingCost: 12, shippingCharged: 4 });
    expect(byFinish("Painted")).toMatchObject({ price: 140, unitCost: 21, shippingCost: 12, shippingCharged: 4 });
  });
});
