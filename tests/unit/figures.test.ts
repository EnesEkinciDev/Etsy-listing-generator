import { describe, expect, it } from "vitest";
import { DEFAULT_FEE_SCHEDULE } from "@/lib/domain/defaults";
import {
  DEFAULT_FIGURE_SETTINGS,
  buildFigureListingDraft,
  FIGURE_KIND_EN,
  FIGURE_KINDS,
  type FigureKind,
  checkFigureReadiness,
  computeFigureUnitCost,
  expectedMaterial,
  priceFigureVariants,
  saleWarnings,
  type FigureShopSettings,
  type FigureSpec,
  type FigureVariant,
} from "@/lib/domain/figures";
import { validateTags, validateTitle } from "@/lib/domain/etsy-validation";
import { productTypesFor, suggestSkuPrefix, DEFAULT_FIGURE_SIZES, defaultBrandFor, hiddenNavFor } from "@/lib/domain/shops";

const RATES: FigureShopSettings = {
  ...DEFAULT_FIGURE_SETTINGS,
  resinCostPerMl: 0.03,
  plaCostPerGram: 0.02,
  machineCostPerHour: 0.5,
  prepLaborPerHour: 15,
  paintLaborPerHour: 20,
  failureAllowancePct: 10,
};

const variant = (p: Partial<FigureVariant> = {}): FigureVariant => ({
  id: "v1",
  productId: "p1",
  sizeId: "s8",
  finish: "UNPAINTED",
  printMaterial: "RESIN",
  materialQty: 200,
  printHours: 8,
  prepHours: 1,
  paintHours: null,
  extraCost: null,
  packagingCost: 4,
  shippingCost: 12,
  shippingCharged: 0,
  price: 160,
  currency: "USD",
  costSource: "tartım",
  costVerifiedAt: null,
  active: true,
  createdAt: "",
  updatedAt: "",
  ...p,
});

const spec = (p: Partial<FigureSpec> = {}): FigureSpec => ({
  id: "f1",
  productId: "p1",
  characterName: "Apollo",
  franchise: null,
  shopSection: "Mythology & History",
  designOrigin: "SELLER_ORIGINAL",
  designerName: null,
  licenseName: null,
  licenseUrl: null,
  licenseVerification: "UNVERIFIED",
  licenseVerifiedAt: null,
  ipCategory: "PUBLIC_DOMAIN",
  ipHolder: null,
  photoKind: "REAL_PHOTO",
  matureContent: false,
  requiresAssembly: true,
  partCount: 3,
  finishes: ["UNPAINTED", "PAINTED"],
  riskAcknowledgedAt: null,
  riskAcknowledgedBy: null,
  riskNote: null,
  createdAt: "",
  updatedAt: "",
  ...p,
});

describe("Figür birim maliyeti", () => {
  it("tüm girdiler varken kalem kalem hesaplar", () => {
    const c = computeFigureUnitCost(variant(), RATES, 8);
    // malzeme 200×0.03=6, makine 8×0.5=4, hazırlık 15, boya 0, fire (6+4)×10%=1, ek 0, ambalaj 4
    expect(c.lines.map((l) => [l.key, l.amount])).toEqual([
      ["material", 6],
      ["machine", 4],
      ["prep", 15],
      ["paint", 0],
      ["failure", 1],
      ["extra", 0],
      ["packaging", 4],
    ]);
    expect(c.total).toBe(30);
    expect(c.missing).toEqual([]);
  });

  it("eksik oran 0 sayılmaz: toplam null ve eksik listelenir", () => {
    const c = computeFigureUnitCost(variant(), { ...RATES, machineCostPerHour: null }, 8);
    expect(c.total).toBeNull();
    expect(c.missing.join(" ")).toMatch(/Makine/);
    expect(c.lines.find((l) => l.key === "machine")?.amount).toBeNull();
  });

  it("boyalı varyasyonda boyama süresi zorunlu", () => {
    const c = computeFigureUnitCost(variant({ finish: "PAINTED", paintHours: null }), RATES, 8);
    expect(c.total).toBeNull();
    expect(c.missing.join(" ")).toMatch(/Boyama süresi/);
    const ok = computeFigureUnitCost(variant({ finish: "PAINTED", paintHours: 3 }), RATES, 8);
    expect(ok.total).toBe(90);
  });

  it("PLA gram oranıyla hesaplanır; boy kuralına uymayan malzeme için not düşer", () => {
    const c = computeFigureUnitCost(variant({ printMaterial: "PLA", materialQty: 500 }), RATES, 8);
    expect(c.lines[0].amount).toBe(10);
    expect(c.notes.join(" ")).toMatch(/reçine beklenir/);
    expect(expectedMaterial(18, RATES)).toBe("PLA");
    expect(expectedMaterial(15.75, RATES)).toBe("RESIN");
    expect(expectedMaterial(8, { ...RATES, resinMaxHeightIn: null })).toBeNull();
  });
});

describe("Figür fiyatlandırma", () => {
  const opts = { minMarginPct: 25, targetMarginPct: 40 };
  it("aktif indirimde kâr alıcının ödediği fiyattan hesaplanır", () => {
    const [noSale] = priceFigureVariants([{ variant: variant(), label: "8in", heightIn: 8 }], DEFAULT_FEE_SCHEDULE, opts, RATES);
    const [sale] = priceFigureVariants([{ variant: variant(), label: "8in", heightIn: 8 }], DEFAULT_FEE_SCHEDULE, opts, { ...RATES, activeSalePct: 45 });
    expect(noSale.salePrice).toBe(160);
    expect(sale.salePrice).toBe(88);
    expect(sale.recommendation!.breakdownAtCurrentPrice!.netSalesRevenue).toBe(88);
    expect(sale.recommendation!.breakdownAtCurrentPrice!.contributionProfit).toBeLessThan(noSale.recommendation!.breakdownAtCurrentPrice!.contributionProfit);
    expect(sale.status).toBe("OK");
  });

  it("maliyet veya kargo eksikse MISSING_COST; düşük fiyat negatif kâr verir", () => {
    const rows = priceFigureVariants(
      [
        { variant: variant({ shippingCost: null }), label: "a", heightIn: 8 },
        { variant: variant({ id: "v2", price: 20 }), label: "b", heightIn: 8 },
      ],
      DEFAULT_FEE_SCHEDULE,
      opts,
      RATES,
    );
    expect(rows[0].status).toBe("MISSING_COST");
    expect(rows[1].status).toBe("NEGATIVE");
  });

  it("uzun süren indirim için uyarı üretir", () => {
    expect(saleWarnings({ ...RATES, activeSalePct: 45, saleStartedOn: "2026-09-01" }, new Date("2026-12-04"))[0]).toMatch(/gündür sürüyor/);
    expect(saleWarnings({ ...RATES, activeSalePct: 45, saleStartedOn: "2026-12-01" }, new Date("2026-12-04"))).toEqual([]);
    expect(saleWarnings({ ...RATES, activeSalePct: 45, saleStartedOn: null })[0]).toMatch(/başlangıç tarihi/);
    expect(saleWarnings(RATES)).toEqual([]);
  });
});

describe("Figür ilan taslağı", () => {
  const sizes = [
    { label: "4 inch / 10.2 cm", heightIn: 4 },
    { label: "18 inch / 45.7 cm", heightIn: 18 },
  ];
  const product = { name: "Apollo", primaryKeyword: "greek god statue", designStyle: "Greek Mythology God", processingTimeDays: 5 };

  it("figür çeşidi başlık, etiket ve girişte kullanılır; çeşidi olmayan eski kayıt tam figürdür", () => {
    const draft = (kind?: FigureKind) => buildFigureListingDraft({ product, spec: spec({ kind }), sizes, finishes: ["UNPAINTED", "PAINTED"], settings: RATES });
    expect(draft().title).toBe(draft("FIGURE").title);
    for (const kind of FIGURE_KINDS) {
      const d = draft(kind);
      const noun = FIGURE_KIND_EN[kind];
      expect(d.title.startsWith(`Apollo ${noun}, `)).toBe(true);
      expect(d.tags).toContain(`apollo ${noun.toLowerCase()}`);
      expect(d.description.split("\n")[0]).toContain(`3D printed ${noun.toLowerCase()}`);
      expect(validateTitle(d.title).valid && validateTags(d.tags).valid).toBe(true);
    }
  });

  it("Etsy kurallarına uyan başlık, etiket ve açıklama üretir", () => {
    const d = buildFigureListingDraft({ product, spec: spec({ designerName: "CarlosE" }), sizes, finishes: ["UNPAINTED", "PAINTED"], settings: RATES });
    expect(d.title).toBe("Apollo Figure, Greek Mythology God, 3D Printed Collectible Statue");
    expect(d.title).not.toMatch(/Painted or Unpainted/);
    expect(validateTitle(d.title).valid).toBe(true);
    expect(validateTags(d.tags).valid).toBe(true);
    expect(d.tags.length).toBeLessThanOrEqual(13);
    expect(d.tags).toContain("greek god statue");
    expect(d.description).toMatch(/No digital STL file is included/);
    expect(d.description).toMatch(/up to 15.75 in \(40 cm\) finished height are printed in resin/);
    expect(d.description).toMatch(/3D model designed by CarlosE/);
    expect(d.description).toMatch(/Production time: 1–5 business days/);
    expect(d.description).toMatch(/Estimated shipping: 2–5 business days/);
    expect(d.description).toMatch(/✨ Product Highlights[\s\S]*🎨 Painted & Unpainted Options[\s\S]*📏 Available Sizes & Materials[\s\S]*🚚 Processing & Shipping[\s\S]*💚 Design Credit/);
    expect(d.materials).toEqual(["Resin", "PLA", "Acrylic paint"]);
    expect(d.problems.filter((p) => /Doğrulanmamış/.test(p))).toEqual([]);
  });

  it("lisanssız üçüncü taraf markasını başlık ve etiketlere koymaz", () => {
    const d = buildFigureListingDraft({
      product: { ...product, name: "Samus", designStyle: "Space Bounty Hunter" },
      spec: spec({ characterName: "Samus", franchise: "Metroid", ipCategory: "THIRD_PARTY_IP" }),
      sizes,
      finishes: ["UNPAINTED"],
      settings: RATES,
    });
    expect(d.title.toLowerCase()).not.toContain("metroid");
    expect(d.tags.join(" ")).not.toContain("metroid");
    expect(d.problems.join(" ")).toMatch(/Metroid/);
    expect(d.description).not.toMatch(/hand-painted/i);
  });

  it("lisanslıysa markayı ekler", () => {
    const d = buildFigureListingDraft({ product, spec: spec({ franchise: "Hades", ipCategory: "LICENSED_IP" }), sizes, finishes: ["PAINTED"], settings: RATES });
    expect(d.title).toContain("Hades");
  });
});

describe("Figür yayına hazırlık", () => {
  it("lisans/IP bilgisi hazırlığı engellemez; maliyet ve ilan kontrol edilir", () => {
    const s = spec();
    const pricing = priceFigureVariants([{ variant: variant(), label: "8in", heightIn: 8 }], DEFAULT_FEE_SCHEDULE, { minMarginPct: 25, targetMarginPct: 40 }, RATES);
    const listing = buildFigureListingDraft({
      product: { name: "Apollo", primaryKeyword: null, designStyle: null, processingTimeDays: null },
      spec: s,
      sizes: [{ label: "8 inch", heightIn: 8 }],
      finishes: ["UNPAINTED"],
      settings: RATES,
    });
    const ok = checkFigureReadiness({ spec: s, pricing, sizes: [{ label: "8 inch", verification: "VERIFIED" }], listing });
    expect(ok.ready).toBe(true);
    const noRights = checkFigureReadiness({
      spec: spec({ designOrigin: "UNKNOWN", licenseVerification: "UNVERIFIED", ipCategory: "THIRD_PARTY_IP", photoKind: "RENDER_ONLY" }),
      pricing,
      sizes: [{ label: "8 inch", verification: "VERIFIED" }],
      listing,
    });
    expect(noRights.ready).toBe(true);
    expect(noRights.checks.map((c) => c.key)).not.toContain("compliance");
    expect(checkFigureReadiness({ spec: s, pricing: [], sizes: [{ label: "8 inch", verification: "VERIFIED" }], listing }).ready).toBe(false);
    expect(checkFigureReadiness({ spec: null, pricing: [], sizes: [], listing: null }).ready).toBe(false);
  });
});

describe("Mağaza iş modeli", () => {
  it("ürün tipleri ve menü iş modeline göre ayrılır", () => {
    expect(productTypesFor("FIGURE_3D")).toEqual(["FIGURE", "FIGURE_SET", "CUSTOM_FIGURE"]);
    expect(productTypesFor("WALLPAPER_POD")).not.toContain("FIGURE");
    expect(hiddenNavFor("FIGURE_3D")).toContain("/design-studio");
    expect(hiddenNavFor("WALLPAPER_POD")).toEqual(["/sizes", "/materials"]);
  });
  it("SKU ön eki önerisi ve figür varsayılanları", () => {
    expect(suggestSkuPrefix("MinorDeitiesUS")).toBe("MD");
    expect(suggestSkuPrefix("Vesper Fern Art Co.")).toBe("VFA");
    expect(DEFAULT_FIGURE_SIZES.map((s) => s.widthIn)).toEqual([4, 6, 8, 10, 12, 14, 16, 18, 20, 21]);
    const b = defaultBrandFor("FIGURE_3D", "MinorDeitiesUS");
    expect(b.etsyShopName).toBe("MinorDeitiesUS");
    expect(b.figureSettings?.resinMaxHeightIn).toBe(15.75);
    expect(b.figureSettings?.machineCostPerHour).toBeNull();
  });
});
