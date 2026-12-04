import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LocalRepository } from "@/lib/data/local-repository";
import { latestKeywordMetrics, listingMomentum, priceStats, type CompetitorSnapshot, type KeywordMetric } from "@/lib/domain/research";
import { parseCsvRows, competitorSnapshotCsvSchema, evidenceSchema, keywordMetricCsvSchema, parsePalette, snapshotSchema, supplierCatalogSchema } from "@/lib/research-schemas";

const snap = (observedAt: string, reviewCount: number | null, favoriteCount: number | null, extra: Partial<CompetitorSnapshot> = {}): CompetitorSnapshot => ({
  id: observedAt,
  competitorListingId: "l1",
  observedAt,
  dataSourceId: null,
  bestsellerBadge: null,
  reviewCount,
  favoriteCount,
  rating: null,
  estimatedSales: null,
  estimatedRevenue: null,
  estimatesProvider: null,
  samplePrice: null,
  fullSizePrice: null,
  regularPrice: null,
  discountedPrice: null,
  shippingPrice: null,
  currency: "USD",
  imageUrls: [],
  ...extra,
});

describe("listingMomentum", () => {
  it("yalnızca gözlemler arası değişimden günlük hız hesaplar", () => {
    const m = listingMomentum([snap("2026-11-01T00:00:00Z", 100, 1000), snap("2026-11-11T00:00:00Z", 120, 1100)]);
    expect(m.reviewsPerDay).toBe(2);
    expect(m.favoritesPerDay).toBe(10);
    expect(m.reviewDelta).toBe(20);
    expect(m.windowDays).toBe(10);
  });

  it("tek gözlemde momentum null'dır (birikmiş yorum sayısı hız sayılmaz)", () => {
    const m = listingMomentum([snap("2026-11-01T00:00:00Z", 5000, 9000)]);
    expect(m.reviewsPerDay).toBeNull();
    expect(m.notes[0]).toMatch(/iki gözlem/);
  });

  it("pencere dışındaki eski gözlemleri dışarıda bırakır ve eksik değerleri atlar", () => {
    const m = listingMomentum(
      [snap("2026-01-01T00:00:00Z", 0, 0), snap("2026-11-01T00:00:00Z", 100, null), snap("2026-11-21T00:00:00Z", 110, 50)],
      30,
    );
    expect(m.reviewsPerDay).toBe(0.5);
    expect(m.favoritesPerDay).toBeNull();
  });

  it("sağlayıcı satış tahmini varsa uyarı ekler", () => {
    const m = listingMomentum([snap("2026-11-01T00:00:00Z", 1, 1, { estimatedSales: 40 }), snap("2026-11-05T00:00:00Z", 2, 2)]);
    expect(m.notes.join(" ")).toMatch(/gerçek satış değildir/);
  });
});

describe("latestKeywordMetrics / priceStats", () => {
  it("farklı sağlayıcıların metriklerini birleştirmez, her biri için en sonu tutar", () => {
    const base = { keywordId: "k", dataSourceId: null, metricDefinition: null, isEstimate: true, confidence: null, sourceUrl: null };
    const rows: KeywordMetric[] = [
      { ...base, id: "1", provider: "eRank", metricName: "searches", metricValue: 100, collectedAt: "2026-10-01" },
      { ...base, id: "2", provider: "eRank", metricName: "searches", metricValue: 150, collectedAt: "2026-11-01" },
      { ...base, id: "3", provider: "Alura", metricName: "searches", metricValue: 900, collectedAt: "2026-09-01" },
    ];
    const latest = latestKeywordMetrics(rows);
    expect(latest.map((m) => `${m.provider}:${m.metricValue}`)).toEqual(["Alura:900", "eRank:150"]);
  });

  it("fiyat istatistiği null değerleri yok sayar", () => {
    expect(priceStats([null, 10, 30, 20])).toEqual({ n: 3, min: 10, max: 30, median: 20 });
    expect(priceStats([null])).toBeNull();
  });
});

describe("Araştırma şemaları ve CSV", () => {
  it("kanıt için tanım ve gerçek/tahmin zorunlu; boş değer 0 olmaz", () => {
    const bad = evidenceSchema.safeParse({ metricName: "x", collectedAt: "2026-12-01", isEstimate: "true", metricValue: "" });
    expect(bad.success).toBe(false);
    const ok = evidenceSchema.parse({ metricName: "x", metricDefinition: "d", collectedAt: "2026-12-01", isEstimate: "tahmin", metricText: "Bestseller", metricValue: "" });
    expect(ok.metricValue).toBeNull();
    expect(ok.isEstimate).toBe(true);
    expect(ok.market).toBe("US");
  });

  it("CSV hepsi-ya-da-hiçbiri: tek hatalı satır tüm içe aktarmayı durdurur", () => {
    const csv = [
      "Phrase,Provider,Metric Name,Metric Value,Is Estimate,Collected At",
      "Dark Floral  Wallpaper,eRank,searches,\"1,200\",yes,2026-12-01",
      "moody wallpaper,Alura,searches,abc,yes,2026-12-01",
    ].join("\n");
    const r = parseCsvRows(csv, keywordMetricCsvSchema);
    expect(r.rows).toHaveLength(0);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toMatch(/Satır 3/);
    const good = parseCsvRows(csv.split("\n").slice(0, 2).join("\n"), keywordMetricCsvSchema);
    expect(good.rows[0]).toMatchObject({ phrase: "dark floral wallpaper", metricValue: 1200, isEstimate: true });
  });

  it("tahmini satış için sağlayıcı zorunlu", () => {
    expect(snapshotSchema.safeParse({ observedAt: "2026-12-01", estimatedSales: "40" }).success).toBe(false);
    expect(snapshotSchema.safeParse({ observedAt: "2026-12-01", estimatedSales: "40", estimatesProvider: "EverBee" }).success).toBe(true);
  });

  it("bestseller CSV satırı mağaza + ilan + gözlemi birlikte doğrular", () => {
    const r = parseCsvRows(
      "shop_name,etsy_listing_id,observed_at,review_count,sample_price,full_size_price,dominant_colors\nRoomBloomArt,123,2026-12-01,10,$6.50,$89.00,\"black, sage\"",
      competitorSnapshotCsvSchema,
    );
    expect(r.errors).toEqual([]);
    expect(r.rows[0]).toMatchObject({ shopName: "RoomBloomArt", etsyListingId: "123", samplePrice: 6.5, fullSizePrice: 89, dominantColors: ["black", "sage"] });
  });

  it("katalogda 'Doğrulandı' için tarih ve kaynak zorunlu", () => {
    expect(supplierCatalogSchema.safeParse({ verification: "VERIFIED" }).success).toBe(false);
    const ok = supplierCatalogSchema.parse({ verification: "verified", lastVerifiedAt: "2026-12-01", verificationSource: "Printseekers quote" });
    expect(ok.verification).toBe("VERIFIED");
    expect(ok.supplier).toBe("Printseekers");
  });

  it("palet ayrıştırıcı ad + HEX okur, kodsuz girdiyi reddeder", () => {
    expect(parsePalette("Ink Black #1e1d1b, #B08D57").palette).toEqual([
      { name: "Ink Black", hex: "#1E1D1B" },
      { name: null, hex: "#B08D57" },
    ]);
    expect(parsePalette("sage green").errors).toHaveLength(1);
  });
});

describe("LocalRepository genel varlık CRUD", () => {
  const repo = () => new LocalRepository(mkdtempSync(path.join(tmpdir(), "vfr-")));

  it("benzersizlik kuralını uygular ve where filtresiyle listeler", async () => {
    const r = repo();
    await r.insert("keywords", [{ phrase: "a", market: "US", cluster: null, intent: null, kind: null }]);
    await expect(r.insert("keywords", [{ phrase: "a", market: "US", cluster: null, intent: null, kind: null }])).rejects.toThrow(/zaten var/);
    await r.insert("keywords", [{ phrase: "a", market: "GB", cluster: null, intent: null, kind: null }]);
    expect(await r.list("keywords", { where: { market: "GB" } })).toHaveLength(1);
  });

  it("toplu eklemede bir satır geçersizse hiçbiri eklenmez", async () => {
    const r = repo();
    const k = { market: "US", cluster: null, intent: null, kind: null };
    await expect(r.insert("keywords", [{ ...k, phrase: "x" }, { ...k, phrase: "x" }])).rejects.toThrow();
    expect(await r.list("keywords")).toHaveLength(0);
  });

  it("silmede alt kayıtları siler veya bağlantıyı boşaltır", async () => {
    const r = repo();
    const [ds] = await r.insert("dataSources", [{ name: "eRank", kind: "CSV", accessTermsUrl: null, termsVerifiedAt: null, notes: null }]);
    const [c] = await r.insert("competitors", [{ shopName: "S", shopUrl: null, segment: null, isBenchmark: false, notes: null, origin: "REAL" }]);
    const listing = {
      competitorId: c.id,
      etsyListingId: "1",
      listingUrl: null,
      title: null,
      category: null,
      listingCreatedAt: null,
      designStyle: null,
      mainMotif: null,
      targetRoom: null,
      mockupStyle: null,
      dominantColors: [],
      materialOptions: [],
      sizeOptions: [],
      seoKeywordClusters: [],
      origin: "REAL" as const,
    };
    const [l] = await r.insert("competitorListings", [listing]);
    await r.insert("competitorSnapshots", [{ ...snap("2026-12-01T00:00:00Z", 1, 1), competitorListingId: l.id, dataSourceId: ds.id }]);
    await r.remove("dataSources", ds.id);
    expect((await r.list("competitorSnapshots"))[0].dataSourceId).toBeNull();
    await r.remove("competitors", c.id);
    expect((await r.get("competitorListings", l.id))?.competitorId).toBeNull();
    await r.remove("competitorListings", l.id);
    expect(await r.list("competitorSnapshots")).toHaveLength(0);
  });

  it("listeleri sıralama alanına göre azalan döndürür ve dışarıya kopya verir", async () => {
    const r = repo();
    const base = { region: "US", trendIndex: null, growthPct: null, category: null, colorPalette: [], sourceUrl: null, isEstimate: false, confidence: null, origin: "REAL" as const };
    await r.insert("pinterestTrends", [
      { ...base, term: "old", observedAt: "2026-01-01T00:00:00Z" },
      { ...base, term: "new", observedAt: "2026-12-01T00:00:00Z" },
    ]);
    const rows = await r.list("pinterestTrends");
    expect(rows.map((t) => t.term)).toEqual(["new", "old"]);
    rows[0].colorPalette.push("mutated");
    expect((await r.list("pinterestTrends"))[0].colorPalette).toEqual([]);
  });
});
