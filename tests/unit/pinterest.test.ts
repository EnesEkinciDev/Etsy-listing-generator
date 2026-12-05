import { describe, expect, it } from "vitest";
import {
  PIN_CONTENT_TYPES,
  PIN_LIMITS,
  buildUtm,
  canTransition,
  checkRepetition,
  checkSchedule,
  etsyListingUrl,
  generatePinCopy,
  parseEtsyListingId,
  parsePinId,
  pinFingerprint,
  rankBoards,
  suggestScheduleSlots,
  summarizePinMetrics,
  textSimilarity,
  validatePin,
  withUtm,
  zonedToUtc,
  type PinCopyInput,
  type PinValidationContext,
  type PinterestContent,
} from "@/lib/domain/pinterest";

const input = (over: Partial<PinCopyInput> = {}): PinCopyInput => ({
  productId: "p1",
  sku: "VF-0001",
  name: "Moody Peony",
  productType: "SEAMLESS_WALLPAPER",
  primaryKeyword: "dark floral wallpaper",
  secondaryKeywords: ["moody botanical"],
  targetRoom: "bedroom",
  designStyle: "dark academia",
  motifs: ["peony", "fern"],
  paletteNames: ["deep green", "burgundy"],
  collectionName: "Night Garden",
  listingTags: ["peony wallpaper"],
  hasSampleVariant: true,
  season: null,
  ...over,
});

const ctx = (over: Partial<PinValidationContext> = {}): PinValidationContext => ({
  productType: "SEAMLESS_WALLPAPER",
  approvedClaims: [],
  competitorNames: ["RivalPaperCo"],
  image: { status: "APPROVED", format: "PORTRAIT_2_3", designVersion: 1, aiRoom: true },
  currentDesignVersion: 1,
  ...over,
});

const pin = (over: Partial<PinterestContent> = {}): PinterestContent => ({
  id: "c1",
  productId: "p1",
  campaignId: null,
  mockupAssetId: "m1",
  contentType: "PRODUCT_SHOWCASE",
  title: "Dark Floral Wallpaper | Moody Peony",
  description: "Moody Peony is a dark academia wallpaper with peony, fern. Room images are digital mockups.",
  keywords: [],
  board: "Bedroom Wallpaper Ideas",
  boardId: null,
  altText: "alt",
  destinationUrl: "https://www.etsy.com/listing/1234567890?utm_source=pinterest",
  utm: {},
  status: "DRAFT",
  scheduledFor: null,
  publishedAt: null,
  externalPinId: null,
  externalPinUrl: null,
  designVersion: 1,
  listingVersionId: null,
  imageSha256: null,
  fingerprint: null,
  validationReport: {},
  notes: null,
  approvedAt: null,
  approvedBy: null,
  scheduledBy: null,
  publishedBy: null,
  publishMethod: null,
  handoffAt: null,
  lastError: null,
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
  ...over,
});

describe("Pinterest içerik paketi", () => {
  it("her içerik türü sınırlar içinde, farklı başlıkla ve deterministik üretilir", () => {
    const titles = new Set<string>();
    for (const t of PIN_CONTENT_TYPES) {
      const a = generatePinCopy(input({ season: "fall" }), t);
      const b = generatePinCopy(input({ season: "fall" }), t);
      expect(a).toEqual(b);
      expect([...a.title].length).toBeLessThanOrEqual(PIN_LIMITS.title);
      expect([...a.description].length).toBeLessThanOrEqual(PIN_LIMITS.descriptionTarget);
      expect([...a.altText].length).toBeLessThanOrEqual(PIN_LIMITS.altText);
      expect(a.keywords.length).toBeLessThanOrEqual(PIN_LIMITS.keywords);
      expect(a.description).not.toMatch(/#\w/);
      expect(a.altText).toMatch(/mockup/);
      titles.add(a.title);
    }
    expect(titles.size).toBe(PIN_CONTENT_TYPES.length);
  });

  it("seamless ürün metninde mural geçmez; mural ürün mural der", () => {
    for (const t of PIN_CONTENT_TYPES) expect(generatePinCopy(input(), t).title.toLowerCase()).not.toMatch(/\bmural\b/);
    expect(generatePinCopy(input({ productType: "WALLPAPER_MURAL" }), "PRODUCT_SHOWCASE").description).toMatch(/wall mural/);
  });

  it("üretilen taslak doğrulamadan geçer (görsel 2:3 onaylı, Etsy ilan hedefi)", () => {
    const c = generatePinCopy(input(), "ROOM_INSPIRATION");
    const r = validatePin({ ...c, board: "x", destinationUrl: withUtm(etsyListingUrl("1234567890"), buildUtm({ sku: "VF-0001", contentType: "ROOM_INSPIRATION" })), utm: {} }, ctx());
    expect(r.issues.filter((i) => i.level === "error")).toEqual([]);
    expect(r.valid).toBe(true);
  });

  it("pano önerisi konu kelimesiyle eşleşen panoyu öne alır", () => {
    const c = generatePinCopy(input(), "ROOM_INSPIRATION");
    const ranked = rankBoards(
      [
        { id: "b1", name: "Kitchen Ideas", topics: ["kitchen"] },
        { id: "b2", name: "Moody Bedroom", topics: ["bedroom", "floral"] },
      ],
      c,
    );
    expect(ranked[0].id).toBe("b2");
    expect(ranked.find((b) => b.id === "b1")).toBeUndefined();
  });
});

describe("Pin doğrulama", () => {
  const base = { title: "Dark Floral Wallpaper", description: "A moody wallpaper. Room images are digital mockups.", altText: "alt", keywords: [], destinationUrl: "https://www.etsy.com/listing/1234567890?utm_source=pinterest", utm: {}, board: "Board" };

  it("uzunluk, iddia, rakip, marka ve mural kuralları", () => {
    expect(validatePin({ ...base, title: "x".repeat(101) }, ctx()).valid).toBe(false);
    expect(validatePin({ ...base, description: "x".repeat(801) }, ctx()).valid).toBe(false);
    expect(validatePin({ ...base, description: "x ".repeat(300) }, ctx()).issues.some((i) => i.level === "warn" && i.field === "description")).toBe(true);
    expect(validatePin({ ...base, description: "Waterproof and eco-friendly wallpaper." }, ctx()).issues.filter((i) => i.field === "claims")).toHaveLength(2);
    expect(validatePin({ ...base, description: "Waterproof wallpaper. mockup" }, ctx({ approvedClaims: ["waterproof"] })).valid).toBe(true);
    expect(validatePin({ ...base, title: "Like RivalPaperCo Wallpaper" }, ctx()).valid).toBe(false);
    expect(validatePin({ ...base, title: "Disney Floral Wallpaper" }, ctx()).valid).toBe(false);
    expect(validatePin({ ...base, title: "Floral Wall Mural" }, ctx()).valid).toBe(false);
    expect(validatePin({ ...base, description: "Seamless mural. mockup" }, ctx({ productType: "WALLPAPER_MURAL" })).valid).toBe(false);
  });

  it("görsel: onaylı, güncel sürüm; 2:3 değilse uyarı; hedef https", () => {
    expect(validatePin(base, ctx({ image: null })).valid).toBe(false);
    expect(validatePin(base, ctx({ image: { status: "COMPOSITED", format: "PORTRAIT_2_3", designVersion: 1, aiRoom: false } })).valid).toBe(false);
    expect(validatePin(base, ctx({ currentDesignVersion: 2 })).valid).toBe(false);
    const r = validatePin(base, ctx({ image: { status: "APPROVED", format: "LANDSCAPE_4_3", designVersion: 1, aiRoom: false } }));
    expect(r.valid).toBe(true);
    expect(r.issues.some((i) => i.field === "image" && i.level === "warn")).toBe(true);
    expect(validatePin({ ...base, destinationUrl: null }, ctx()).valid).toBe(false);
    expect(validatePin({ ...base, destinationUrl: "http://www.etsy.com/listing/123456789" }, ctx()).valid).toBe(false);
    expect(validatePin({ ...base, destinationUrl: "https://www.etsy.com/shop/VesperFernArtCo" }, ctx()).issues.some((i) => i.field === "destinationUrl" && i.level === "warn")).toBe(true);
  });
});

describe("UTM ve bağlantılar", () => {
  it("UTM parametreleri ve Etsy/pin ID ayrıştırma", () => {
    const utm = buildUtm({ sku: "VF-0001", contentType: "COLOR_PALETTE", variant: 2 });
    expect(utm).toEqual({ utm_source: "pinterest", utm_medium: "social", utm_campaign: "vf-0001", utm_content: "color-palette-v2" });
    const url = new URL(withUtm(etsyListingUrl("1234567890"), utm));
    expect(url.origin + url.pathname).toBe("https://www.etsy.com/listing/1234567890");
    expect(url.searchParams.get("utm_content")).toBe("color-palette-v2");
    expect(parseEtsyListingId("https://www.etsy.com/listing/1234567890/moody-peony?ref=shop")).toBe("1234567890");
    expect(parseEtsyListingId("1234567890")).toBe("1234567890");
    expect(parseEtsyListingId("https://evil.example.com/listing/1234567890")).toBeNull();
    expect(parsePinId("https://www.pinterest.com/pin/987654321012/")).toBe("987654321012");
    expect(parsePinId("https://example.com/pin/987654321012/")).toBeNull();
  });
});

describe("Tekrar / spam kontrolü", () => {
  it("aynı görsel + metin hata, çok benzer metin hata, farklı açı geçer", () => {
    const a = pin({ id: "a", fingerprint: pinFingerprint(pin()) });
    expect(checkRepetition(pin({ id: "b" }), [a]).some((i) => i.level === "error")).toBe(true);
    expect(textSimilarity("Dark floral wallpaper ideas", "dark floral wallpaper ideas")).toBe(1);
    const other = pin({ id: "c", mockupAssetId: "m2", title: "Burgundy + Deep Green Palette for Your Walls", description: "Color palette inspiration: deep green, burgundy." });
    expect(checkRepetition(other, [a])).toEqual([]);
    expect(checkRepetition(pin({ id: "d", status: "ARCHIVED" }), [pin({ id: "e", status: "ARCHIVED" })])).toEqual([]);
  });

  it("zamanlama: aynı ürün 24 saat, aynı görsel+pano 30 gün kuralı", () => {
    const at = "2026-12-10T01:30:00.000Z";
    const s = pin({ id: "s", status: "SCHEDULED", scheduledFor: at, approvedAt: at });
    const cand = pin({ id: "n", mockupAssetId: "m9", board: "Other" });
    expect(checkSchedule(cand, "2026-12-10T12:00:00.000Z", [s]).some((i) => i.level === "error")).toBe(true);
    expect(checkSchedule(cand, "2026-12-12T01:30:00.000Z", [s])).toEqual([]);
    const otherProduct = pin({ id: "o", productId: "p2", board: "Bedroom Wallpaper Ideas" });
    expect(checkSchedule(otherProduct, "2026-12-20T01:30:00.000Z", [s]).some((i) => i.message.includes("Aynı görsel"))).toBe(true);
    expect(checkSchedule(otherProduct, "2027-01-20T01:30:00.000Z", [s])).toEqual([]);
  });

  it("öneriler kurallara uyar, gelecekte ve günde en fazla bir tane", () => {
    const now = "2026-12-05T10:00:00.000Z";
    const s = pin({ id: "s", status: "SCHEDULED", scheduledFor: "2026-12-06T01:30:00.000Z" });
    const slots = suggestScheduleSlots(pin({ id: "n", mockupAssetId: "m9" }), [s], now, 3);
    expect(slots).toHaveLength(3);
    for (const x of slots) {
      expect(Date.parse(x)).toBeGreaterThan(Date.parse(now));
      expect(Math.abs(Date.parse(x) - Date.parse(s.scheduledFor!))).toBeGreaterThanOrEqual(24 * 3_600_000);
    }
    expect(new Set(slots.map((x) => x.slice(0, 10))).size).toBe(3);
  });

  it("ET → UTC dönüşümü yaz/kış saatini dikkate alır", () => {
    expect(zonedToUtc(2026, 12, 10, 20, 30, "America/New_York")).toBe("2026-12-11T01:30:00.000Z");
    expect(zonedToUtc(2026, 7, 10, 20, 30, "America/New_York")).toBe("2026-07-11T00:30:00.000Z");
  });
});

describe("İş akışı ve metrikler", () => {
  it("geçişler: yayın yalnızca onaylı/zamanlanmış pinden, arşivden dönüş yok", () => {
    expect(canTransition("DRAFT", "SCHEDULE")).toBe(false);
    expect(canTransition("DRAFT", "MARK_PUBLISHED")).toBe(false);
    expect(canTransition("APPROVED", "SCHEDULE")).toBe(true);
    expect(canTransition("SCHEDULED", "HANDOFF")).toBe(true);
    expect(canTransition("APPROVED", "HANDOFF")).toBe(false);
    expect(canTransition("PUBLISHED", "EDIT")).toBe(false);
    expect(canTransition("ARCHIVED", "APPROVE")).toBe(false);
  });

  it("eksik metrik 0 sayılmaz, demo hariç, oranlar yalnızca eşleşen dönemlerden", () => {
    expect(summarizePinMetrics([])).toMatchObject({ impressions: null, outboundCtr: null, periods: 0 });
    const s = summarizePinMetrics([
      { impressions: 1000, saves: 10, pinClicks: null, outboundClicks: 20, origin: "REAL" },
      { impressions: null, saves: 5, pinClicks: null, outboundClicks: 7, origin: "IMPORTED" },
      { impressions: 99999, saves: 999, pinClicks: 999, outboundClicks: 999, origin: "DEMO" },
    ]);
    expect(s.impressions).toBe(1000);
    expect(s.saves).toBe(15);
    expect(s.pinClicks).toBeNull();
    expect(s.outboundClicks).toBe(27);
    expect(s.outboundCtr).toBeCloseTo(0.02);
    expect(s.saveRate).toBeCloseTo(0.01);
    expect(s.periods).toBe(2);
  });
});
