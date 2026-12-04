import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { buildGalleryPlan, galleryReadyCount } from "@/lib/domain/gallery";
import { approvedClaims, buildAltTexts, generateListing, validateListing, type ListingInput } from "@/lib/domain/listing-engine";
import type { Material, ProductSize } from "@/lib/domain/types";
import { crc32, createZip } from "@/lib/zip";

vi.mock("server-only", () => ({}));
const cards = await import("@/lib/services/gallery-cards");

const mat = (over: Partial<Material> = {}): Material => ({
  id: "m1",
  name: "Peel & Stick Matte",
  supplierMaterialId: null,
  description: "Removable matte finish.",
  verification: "VERIFIED",
  claims: [{ claim: "removable", documentRef: "spec.pdf", verified: true }],
  active: true,
  ...over,
});
const size = (over: Partial<ProductSize> = {}): ProductSize => ({
  id: "s1",
  kind: "PANEL",
  label: "Panel",
  widthIn: 24,
  heightIn: 108,
  verification: "VERIFIED",
  source: "Printseekers",
  active: true,
  ...over,
});

const input = (over: Partial<ListingInput> = {}): ListingInput => ({
  productId: "p1",
  sku: "VF-0001",
  name: "Moody Peony",
  productType: "SEAMLESS_WALLPAPER",
  repeatType: "HALF_DROP",
  repeatWidthIn: 24,
  repeatHeightIn: 24,
  primaryKeyword: "dark floral wallpaper",
  secondaryKeywords: ["moody botanical", "peony wallpaper"],
  targetRoom: "bedroom",
  designStyle: "vintage",
  motifs: ["peony", "fern"],
  paletteNames: ["charcoal", "blush"],
  background: "dark",
  physicalScale: "medium",
  differentiationPoints: [],
  materials: [mat()],
  sizes: [size()],
  processingTimeDays: 5,
  competitorNames: ["RivalShopCo"],
  researchKeywords: ["peony wall decor"],
  hasSampleVariant: false,
  ...over,
});

const ctxFor = (i: ListingInput) => ({
  productType: i.productType,
  approvedClaims: approvedClaims(i.materials),
  competitorNames: i.competitorNames,
  verifiedMaterialCount: i.materials.filter((m) => m.verification === "VERIFIED").length,
  verifiedSizeCount: i.sizes.filter((s) => s.verification === "VERIFIED").length,
});

describe("İlan üretimi (generateListing)", () => {
  it("Etsy sınırlarına uyan ve doğrulamadan geçen bir ilan üretir", () => {
    const i = input();
    const g = generateListing(i);
    expect([...g.title].length).toBeLessThanOrEqual(140);
    expect(g.tags.length).toBeLessThanOrEqual(13);
    expect(g.tags.every((t) => [...t].length <= 20)).toBe(true);
    expect(new Set(g.tags).size).toBe(g.tags.length);
    expect(g.description.toLowerCase()).toContain("mockup");
    const r = validateListing({ title: g.title, tags: g.tags, description: g.description, altTexts: buildAltTexts(i, ["HERO", "FLAT"]), primaryKeyword: g.primaryKeyword }, ctxFor(i));
    expect(r.issues.filter((x) => x.level === "error")).toEqual([]);
    expect(r.valid).toBe(true);
  });

  it("deterministiktir ve rakip adını metne koymaz", () => {
    const a = generateListing(input());
    const b = generateListing(input());
    expect(a).toEqual(b);
    expect([a.title, a.description, ...a.tags].join(" ").toLowerCase()).not.toContain("rivalshopco");
  });

  it("seamless ürün başlığında 'mural' geçmez; mural ürün mural olarak tanıtılır", () => {
    expect(generateListing(input()).title.toLowerCase()).not.toMatch(/\bmural\b/);
    const m = input({ productType: "WALLPAPER_MURAL", repeatType: null });
    const g = generateListing(m);
    expect(g.description.toLowerCase()).toContain("mural");
  });

  it("doğrulanmamış malzeme/ölçü açıklamaya girmez", () => {
    const i = input({ materials: [mat(), mat({ id: "m2", name: "Grasscloth Deluxe", verification: "UNVERIFIED" })], sizes: [size(), size({ id: "s2", label: "Giant Roll", widthIn: 52, verification: "UNVERIFIED" })] });
    const g = generateListing(i);
    expect(g.description).not.toContain("Grasscloth Deluxe");
    expect(g.description).not.toContain("Giant Roll");
  });
});

describe("İlan doğrulama raporu (validateListing)", () => {
  const base = () => {
    const i = input();
    const g = generateListing(i);
    return { i, d: { title: g.title, tags: g.tags, description: g.description, altTexts: [], primaryKeyword: g.primaryKeyword } };
  };

  it("140 karakteri aşan başlık ve 20+ karakterli tag hata verir", () => {
    const { i, d } = base();
    const r = validateListing({ ...d, title: "x ".repeat(80), tags: [...d.tags.slice(0, 12), "this tag is far too long"] }, ctxFor(i));
    expect(r.valid).toBe(false);
    expect(r.issues.some((x) => x.field === "title" && x.level === "error")).toBe(true);
    expect(r.issues.some((x) => x.field === "tags" && x.level === "error")).toBe(true);
    expect(r.tagLengths.at(-1)?.length).toBe(24);
  });

  it("doğrulanmamış iddia, rakip adı ve marka terimini yakalar", () => {
    const { i, d } = base();
    const r = validateListing({ ...d, description: `${d.description}\nWaterproof and eco-friendly, like RivalShopCo and William Morris.` }, ctxFor(i));
    const fields = r.issues.filter((x) => x.level === "error").map((x) => x.field);
    expect(fields).toContain("claims");
    expect(fields).toContain("competitors");
    expect(fields).toContain("trademark");
  });

  it("seamless başlıkta 'mural' ve doğrulanmış veri yokluğu hata verir", () => {
    const { i, d } = base();
    const r = validateListing({ ...d, title: `${d.title} Mural`.slice(0, 140) }, { ...ctxFor(i), verifiedMaterialCount: 0, verifiedSizeCount: 0 });
    const msgs = r.issues.filter((x) => x.level === "error").map((x) => x.field);
    expect(msgs).toEqual(expect.arrayContaining(["title", "materials", "sizes"]));
  });

  it("mockup uyarısı eksikse uyarı verir ama hata değildir", () => {
    const { i, d } = base();
    const r = validateListing({ ...d, description: d.description.replace(/mockups?/gi, "images") }, ctxFor(i));
    expect(r.issues.some((x) => x.field === "description" && x.level === "warn")).toBe(true);
  });
});

describe("Galeri planı", () => {
  const mock = (id: string, role: string, status = "APPROVED", designVersion = 1) => ({ id, role, format: "LANDSCAPE_4_3", status, designVersion, createdAt: "2026-12-01T00:00:00Z" }) as never;

  it("8 yuva; detay yuvası gerçek fotoğraf olmadan daima eksik", () => {
    const plan = buildGalleryPlan({ mockups: [mock("a", "HERO"), mock("b", "WIDE"), mock("c", "SECONDARY", "DRAFT")], designVersion: 1, hasArtwork: true, verifiedSizeCount: 1, verifiedMaterialCount: 1, hasSampleOption: true });
    expect(plan.map((s) => s.slot)).toEqual(["HERO", "WIDE", "FLAT", "DETAIL", "SECONDARY", "SIZE_GUIDE", "MATERIAL_GUIDE", "SAMPLE_GUIDE"]);
    expect(plan.find((s) => s.slot === "DETAIL")?.status).toBe("MISSING");
    expect(plan.find((s) => s.slot === "HERO")).toMatchObject({ status: "READY", mockupId: "a" });
    expect(plan.find((s) => s.slot === "SECONDARY")?.status).toBe("DRAFT");
    expect(galleryReadyCount(plan)).toBe(6);
  });

  it("eski tasarım sürümü ve QC'den kalan mockup kullanılmaz; doğrulanmamış veriyle kart üretilmez", () => {
    const plan = buildGalleryPlan({ mockups: [mock("a", "HERO", "APPROVED", 1), mock("b", "HERO", "QC_FAILED", 2)], designVersion: 2, hasArtwork: false, verifiedSizeCount: 0, verifiedMaterialCount: 0, hasSampleOption: false });
    expect(plan.find((s) => s.slot === "HERO")?.status).toBe("MISSING");
    expect(plan.find((s) => s.slot === "FLAT")?.status).toBe("MISSING");
    expect(plan.find((s) => s.slot === "SIZE_GUIDE")?.status).toBe("MISSING");
    expect(plan.find((s) => s.slot === "MATERIAL_GUIDE")?.status).toBe("MISSING");
  });

  it("aynı mockup iki yuvada kullanılmaz (WIDE yedeği HERO)", () => {
    const plan = buildGalleryPlan({ mockups: [mock("a", "HERO"), mock("b", "HERO")], designVersion: 1, hasArtwork: true, verifiedSizeCount: 1, verifiedMaterialCount: 1, hasSampleOption: false });
    expect(plan[0].mockupId).toBe("a");
    expect(plan[1].mockupId).toBe("b");
  });
});

describe("ZIP (STORE)", () => {
  it("crc32 bilinen değeri verir", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("dosyaları sıkıştırmadan, UTF-8 adlarıyla paketler", () => {
    const zip = createZip([
      { name: "listing.txt", data: "Merhaba dünya" },
      { name: "images/01_hero.jpg", data: new Uint8Array([1, 2, 3]) },
    ]);
    expect(zip.readUInt32LE(0)).toBe(0x04034b50);
    const eocd = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    expect(zip.readUInt16LE(eocd + 10)).toBe(2);
    expect(zip.includes(Buffer.from("Merhaba dünya"))).toBe(true);
    expect(zip.includes(Buffer.from("images/01_hero.jpg"))).toBe(true);
  });
});

describe("Galeri teknik kartları (gerçek metin katmanı)", () => {
  const p = { name: "Moody Peony", productType: "SEAMLESS_WALLPAPER" as const, processingTimeDays: 5 };

  it("ölçü/malzeme/numune kartları 3200×2400 sRGB JPEG üretir", async () => {
    for (const buf of [await cards.sizeGuideCard(p, [size()]), await cards.materialGuideCard(p, [mat()]), await cards.sampleGuideCard(p, true)]) {
      const m = await sharp(buf).metadata();
      expect(m).toMatchObject({ format: "jpeg", width: 3200, height: 2400 });
    }
  }, 30_000);

  it("doğrulanmış veri yoksa kart üretmeyi reddeder", async () => {
    await expect(cards.sizeGuideCard(p, [size({ verification: "UNVERIFIED" })])).rejects.toThrow();
    await expect(cards.materialGuideCard(p, [mat({ verification: "PENDING_PARTNER" })])).rejects.toThrow();
  });

  it("düz önizleme: seamless karo döşenir, mural kırpılmadan sığdırılır", async () => {
    const art = await sharp({ create: { width: 400, height: 400, channels: 3, background: { r: 200, g: 30, b: 60 } } }).png().toBuffer();
    const tile = await cards.flatPreview(art, { productType: "SEAMLESS_WALLPAPER", repeatType: "HALF_DROP", repeatWidthIn: 24, repeatHeightIn: 24 });
    const mural = await cards.flatPreview(art, { productType: "WALLPAPER_MURAL", repeatType: null, repeatWidthIn: null, repeatHeightIn: null });
    for (const b of [tile, mural]) expect(await sharp(b).metadata()).toMatchObject({ width: 3200, height: 2400 });
    // Tekdüze desen döşendiğinde merkez pikseli kaynak rengini korur
    const { data } = await sharp(tile).extract({ left: 1600, top: 1200, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
    expect(Math.abs(data[0] - 200)).toBeLessThan(6);
  }, 30_000);
});

describe("Seyrek brief", () => {
  it("yalnızca birincil keyword ve tek motifle bile 13 geçerli tag üretilir", () => {
    const tags = generateListing(input({ primaryKeyword: "dark peony wallpaper", secondaryKeywords: [], researchKeywords: [], targetRoom: null, designStyle: null, motifs: ["peony"], paletteNames: [] })).tags;
    expect(tags).toHaveLength(13);
    expect(tags.every((t) => [...t].length <= 20)).toBe(true);
  });
});

describe("Rakip adı temizliği", () => {
  it("açıklamadaki bölüm satırlarını bozmaz", () => {
    const d = generateListing(input()).description;
    expect(d).toContain("\n\nDESIGN DETAILS\n");
    expect(d).toContain("\n\nHOW TO ORDER\n1.");
  });
});
