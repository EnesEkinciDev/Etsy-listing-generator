import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LocalRepository } from "@/lib/data/local-repository";

const repo = () => new LocalRepository(mkdtempSync(path.join(tmpdir(), "vf-")));
const base = {
  name: "Test",
  productType: "SEAMLESS_WALLPAPER" as const,
  collectionId: null,
  repeatType: "STRAIGHT" as const,
  repeatWidthIn: 28,
  repeatHeightIn: 42,
  primaryKeyword: null,
  targetRoom: null,
  designStyle: null,
  targetMarket: "US",
  processingTimeDays: null,
  productionLocation: null,
  notes: null,
  status: "DISCOVERED" as const,
  etsyListingId: null,
  opportunityScore: null,
  dataConfidence: null,
};

describe("LocalRepository", () => {
  it("eşzamanlı ilk okumalarda yarış durumu oluşmaz", async () => {
    const r = repo();
    await expect(Promise.all([r.listProducts(), r.getBrandSettings(), r.listSizes(), r.listMaterials()])).resolves.toHaveLength(4);
  });

  it("eşzamanlı yazmalarda benzersiz SKU üretir", async () => {
    const r = repo();
    const created = await Promise.all(Array.from({ length: 5 }, () => r.createProduct(base)));
    expect(new Set(created.map((p) => p.sku)).size).toBe(5);
    expect(created.map((p) => p.sku).sort()[0]).toBe("VF-0001");
  });

  it("demo verisi varsayılan olarak hariç tutulur ve yalnızca demo silinir", async () => {
    const r = repo();
    await r.createProduct(base);
    await r.createProduct({ ...base, origin: "DEMO" });
    expect(await r.listProducts()).toHaveLength(1);
    expect(await r.listProducts({ includeDemo: true })).toHaveLength(2);
    await r.clearDemoData();
    expect(await r.listProducts({ includeDemo: true })).toHaveLength(1);
  });

  it("aynı malzeme × ölçü varyasyonunu iki kez eklemez", async () => {
    const r = repo();
    const p = await r.createProduct(base);
    const [m] = await r.listMaterials();
    const [s] = await r.listSizes();
    const v = { productId: p.id, materialId: m.id, sizeId: s.id, productionCost: null, shippingCost: null, price: null, currency: "USD", costVerifiedAt: null, costSource: null, active: true };
    await r.saveVariant(v);
    await expect(r.saveVariant(v)).rejects.toThrow(/zaten var/);
  });

  it("aynı depolama yolu tekrar kullanılamaz (overwrite yasak)", async () => {
    const r = repo();
    const p = await r.createProduct(base);
    const a = { productId: p.id, designVersion: 1, stage: "ORIGINAL" as const, fileName: "a.png", storagePath: "x/a.png", mimeType: "image/png", bytes: 1, sha256: "h", widthPx: 1, heightPx: 1, parentAssetId: null };
    await r.createArtwork(a);
    await expect(r.createArtwork(a)).rejects.toThrow(/overwrite/);
  });

  it("varsayılan mural ölçüleri 7 tane; eksikler uydurulmaz", async () => {
    const sizes = await repo().listSizes();
    expect(sizes.filter((s) => s.kind === "MURAL")).toHaveLength(7);
    expect(sizes.every((s) => s.verification !== "VERIFIED")).toBe(true);
  });
});

describe("Çoklu mağaza (yerel)", () => {
  it("her mağaza kendi dosyasında, kendi SKU ön eki ve varsayılanlarıyla çalışır", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "vf-shops-"));
    const vf = new LocalRepository(dir);
    const md = new LocalRepository(dir, { fileName: "local-db.11111111-1111-1111-1111-111111111111.json", businessType: "FIGURE_3D", skuPrefix: "MD", shopName: "MinorDeitiesUS" });
    const base = {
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
      status: "DISCOVERED" as const,
      etsyListingId: null,
      opportunityScore: null,
      dataConfidence: null,
    };
    const a = await vf.createProduct({ ...base, name: "Peony", productType: "SEAMLESS_WALLPAPER" });
    const b = await md.createProduct({ ...base, name: "Apollo", productType: "FIGURE" });
    expect(a.sku).toBe("VF-0001");
    expect(b.sku).toBe("MD-0001");
    expect((await vf.listProducts()).map((p) => p.name)).toEqual(["Peony"]);
    expect((await md.listProducts()).map((p) => p.name)).toEqual(["Apollo"]);
    expect((await md.getBrandSettings()).etsyShopName).toBe("MinorDeitiesUS");
    const sizes = await md.listSizes();
    expect(sizes.every((s) => s.kind === "FIGURE_HEIGHT")).toBe(true);
    expect((await vf.listSizes()).some((s) => s.kind === "FIGURE_HEIGHT")).toBe(false);

    const [spec] = await md.insert("figureSpecs", [
      {
        productId: b.id,
        characterName: "Apollo",
        franchise: null,
        shopSection: null,
        designOrigin: "LICENSED_STL",
        designerName: "CarlosE",
        licenseName: null,
        licenseUrl: null,
        licenseVerification: "UNVERIFIED",
        licenseVerifiedAt: null,
        ipCategory: "PUBLIC_DOMAIN",
        ipHolder: null,
        photoKind: "RENDER_ONLY",
        matureContent: false,
        requiresAssembly: null,
        partCount: null,
        finishes: ["UNPAINTED", "PAINTED"],
        riskAcknowledgedAt: null,
        riskAcknowledgedBy: null,
        riskNote: null,
      },
    ]);
    expect(spec.finishes).toEqual(["UNPAINTED", "PAINTED"]);
    const row = {
      productId: b.id,
      sizeId: sizes[0].id,
      finish: "UNPAINTED" as const,
      printMaterial: "RESIN" as const,
      materialQty: 100,
      printHours: null,
      prepHours: null,
      paintHours: null,
      extraCost: null,
      packagingCost: null,
      shippingCost: null,
      shippingCharged: null,
      price: 160,
      currency: "USD",
      costSource: null,
      costVerifiedAt: null,
      active: true,
    };
    await md.insert("figureVariants", [row]);
    await expect(md.insert("figureVariants", [row])).rejects.toThrow(/benzersiz/);
    expect(await vf.list("figureVariants")).toEqual([]);
  });
});
