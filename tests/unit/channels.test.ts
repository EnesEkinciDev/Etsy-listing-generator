import { describe, expect, it } from "vitest";
import {
  channelPrice, channelProfit, descriptionHtml, etsyListingIdFromUrl, productProblems, shopifyCsv, shopifyHandle, shopifyProductInput, shortTitle, variantSkus,
  type ChannelProduct, type SalesChannel,
} from "@/lib/domain/channels";
import { DEFAULT_FEE_SCHEDULE } from "@/lib/domain/defaults";
import { CATEGORY_TEMPLATES, checkGeneralReadiness, combineOptions, generalTextProblems, MAX_OPTIONS, optionProblem, type GeneralSpec, type GeneralVariant } from "@/lib/domain/product-categories";
import { isWallpaperType, productTypesFor, sellableTypesFor } from "@/lib/domain/shops";
import { parseCsv } from "@/lib/csv";

const channel = (over: Partial<SalesChannel> = {}): SalesChannel => ({
  id: "c1", kind: "SHOPIFY", name: "Shopify", url: null, priceAdjustmentPct: 0, commissionPct: 0, paymentPct: 0.029, paymentFixed: 0.3, active: true, createdAt: "", updatedAt: "", ...over,
});
const product = (over: Partial<ChannelProduct> = {}): ChannelProduct => ({
  sku: "MD-0001", title: "Apollo Figure", seoTitle: "Apollo Figure, Greek Mythology God, 3D Printed Collectible Statue for Bookshelf Decor", description: "Hello <b>\n\n• One\n• Two & three",
  tags: ["greek god", "statue"], productType: "3D Printed Figure", vendor: "MinorDeitiesUS", options: ["Size", "Finish"],
  variants: [
    { values: ["6 in", "Painted"], price: 160, unitCost: 30, shippingCost: 12, shippingCharged: 0 },
    { values: ["6 in", "Unpainted"], price: 100, unitCost: null, shippingCost: 12, shippingCharged: 0 },
  ],
  problems: [], etsyDiscount: 0.45, ...over,
});

describe("satış kanalları", () => {
  it("kanal fiyat farkı ve kâr; Etsy indirimi diğer kanala taşınmaz", () => {
    expect(channelPrice(160, { priceAdjustmentPct: -45 })).toBe(88);
    expect(channelPrice(null, { priceAdjustmentPct: 10 })).toBeNull();
    const [a, b] = channelProfit(product(), channel(), DEFAULT_FEE_SCHEDULE);
    // 160 − 30 − 12 − (160 × 0.029 + 0.30) − 160 × 0.03 (mağazanın iade payı)
    expect(a).toMatchObject({ price: 160, paid: 160, profit: 108.26, missing: null });
    expect(b).toMatchObject({ profit: null, marginPct: null, missing: "Maliyet eksik" });
    expect(channelProfit(product(), channel({ kind: "ETSY" }), DEFAULT_FEE_SCHEDULE)[0].paid).toBe(88);
  });
  it("ücreti girilmemiş kanalda kâr hesaplanmaz", () => {
    expect(channelProfit(product(), channel({ commissionPct: null }), DEFAULT_FEE_SCHEDULE)[0]).toMatchObject({ profit: null, missing: "Kanal ücretleri girilmedi" });
  });
  it("eksik ve çakışan varyasyonları yakalar", () => {
    expect(productProblems(product())).toEqual([]);
    const v = product().variants[0];
    const bad = productProblems(product({ title: " ", variants: [v, { ...v, values: ["6 IN", "painted"], price: null }] })).join(" ");
    expect(bad).toMatch(/Başlık yok/);
    expect(bad).toMatch(/1 varyasyonun fiyatı yok/);
    expect(bad).toMatch(/Aynı seçeneklere/);
  });
  it("başlık, handle, SKU ve HTML", () => {
    expect(shortTitle("Apollo Figure, Greek God | Statue")).toBe("Apollo Figure");
    expect(shopifyHandle({ title: "Café Apollo!", sku: "MD-0001" })).toBe("cafe-apollo-md-0001");
    expect(variantSkus(product())).toEqual(["MD-0001-6-IN-PAINTED", "MD-0001-6-IN-UNPAINTED"]);
    const v = product().variants[0];
    expect(new Set(variantSkus({ sku: "X", variants: [{ ...v, values: ["Ş"] }, { ...v, values: ["Ç!"] }, { ...v, values: ["ç"] }] })).size).toBe(3);
    expect(descriptionHtml(product().description)).toBe("<p>Hello &lt;b&gt;</p>\n<ul><li>One</li><li>Two &amp; three</li></ul>");
  });
  it("Shopify CSV'si taslaktır; ürün alanları yalnızca ilk satırdadır", () => {
    const rows = parseCsv(shopifyCsv(product(), channel({ priceAdjustmentPct: -45 })));
    const text = JSON.stringify(rows);
    expect(text).toContain("draft");
    expect(text).toContain("88.00");
    expect(text).not.toContain("active");
    const single = shopifyCsv(product({ options: [], variants: [{ ...product().variants[0], values: [] }] }), channel());
    expect(single).toContain("Default Title");
  });
  it("Shopify girdisi: ilk gönderim DRAFT, güncelleme durumu ve handle'ı değiştirmez", () => {
    const first = shopifyProductInput(product(), channel(), null);
    expect(first.identifier).toEqual({ handle: "apollo-figure-md-0001" });
    expect(first.input).toMatchObject({ status: "DRAFT", handle: "apollo-figure-md-0001" });
    expect(first.input.productOptions).toEqual([
      { name: "Size", position: 1, values: [{ name: "6 in" }] },
      { name: "Finish", position: 2, values: [{ name: "Painted" }, { name: "Unpainted" }] },
    ]);
    expect(first.input.variants[0]).toMatchObject({ price: "160.00", inventoryItem: { tracked: false, cost: "30.00" } });
    expect([...first.input.seo.title].length).toBeLessThanOrEqual(70);
    const again = shopifyProductInput(product(), channel(), "gid://shopify/Product/1");
    expect(again.identifier).toEqual({ id: "gid://shopify/Product/1" });
    expect(again.input).not.toHaveProperty("status");
    expect(again.input).not.toHaveProperty("handle");
    expect(again.input.variants[0].inventoryItem).toEqual({ cost: "30.00" });
    expect(again.input.variants[1]).not.toHaveProperty("inventoryItem");
  });
  it("Etsy bağlantısından ilan numarası", () => {
    expect(etsyListingIdFromUrl("https://www.etsy.com/listing/123456/apollo")).toBe("123456");
    expect(etsyListingIdFromUrl("https://www.etsy.com/uk/listing/123456")).toBe("123456");
    expect(etsyListingIdFromUrl("https://evil.com/etsy.com/listing/1")).toBeNull();
    expect(etsyListingIdFromUrl("https://notetsy.com/listing/1")).toBeNull();
  });
});

describe("serbest ürün çeşitleri", () => {
  const spec: GeneralSpec = { id: "s", productId: "p", categoryId: "c", title: "Moon Lamp, Night Light", description: "A warm lamp.", tags: ["moon lamp"], materials: null, createdAt: "", updatedAt: "" };
  const variant: GeneralVariant = {
    id: "v", productId: "p", option1: "Small", option2: "", option3: "", unitCost: 10, shippingCost: 5, shippingCharged: 0, price: 40, currency: "USD", costSource: null, active: true, createdAt: "", updatedAt: "",
  };
  it("hazır çeşitler geçerli ve benzersizdir", () => {
    expect(new Set(CATEGORY_TEMPLATES.map((t) => t.key)).size).toBe(CATEGORY_TEMPLATES.length);
    expect(CATEGORY_TEMPLATES.every((t) => t.optionNames.length > 0 && t.optionNames.length <= MAX_OPTIONS)).toBe(true);
  });
  it("her mağaza GENERAL satabilir; ana hat tipleri değişmez", () => {
    for (const b of ["WALLPAPER_POD", "FIGURE_3D"] as const) {
      expect(sellableTypesFor(b)).toEqual([...productTypesFor(b), "GENERAL"]);
      expect(productTypesFor(b)).not.toContain("GENERAL");
    }
    expect([isWallpaperType("GENERAL"), isWallpaperType("FIGURE"), isWallpaperType("SAMPLE")]).toEqual([false, false, true]);
  });
  it("birleşim ve seçenek uyumu", () => {
    expect(combineOptions([["S", "M"], ["Red", "Blue"]])).toEqual([["S", "Red"], ["S", "Blue"], ["M", "Red"], ["M", "Blue"]]);
    expect(combineOptions([])).toEqual([[]]);
    expect(optionProblem(["Size"], ["S", "", ""])).toBeNull();
    expect(optionProblem(["Size"], ["", "", ""])).toMatch(/Size/);
    expect(optionProblem(["Size"], ["S", "Red", ""])).toMatch(/olmayan/);
  });
  it("hazırlık: eksik maliyet ve doğrulanmamış iddia engeller", () => {
    expect(checkGeneralReadiness(spec, [variant]).ready).toBe(true);
    expect(checkGeneralReadiness(null, []).ready).toBe(false);
    expect(checkGeneralReadiness(spec, [{ ...variant, unitCost: null }]).checks.find((c) => c.key === "pricing")).toMatchObject({ passed: false, detail: "Eksik: Small" });
    expect(generalTextProblems({ ...spec, description: "Made in USA and waterproof." }).join(" ")).toMatch(/Doğrulanmamış iddialar/);
  });
});
