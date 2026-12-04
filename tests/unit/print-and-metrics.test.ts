import { describe, expect, it } from "vitest";
import { checkResolution, requiredPixels } from "@/lib/domain/print-resolution";
import { dailySeries, orderWindow, trafficWindow } from "@/lib/domain/metrics";
import { checkReadyToPublish, findUnverifiedClaims, requiresUserApproval } from "@/lib/domain/readiness";
import type { Order } from "@/lib/domain/types";

describe("Baskı çözünürlüğü", () => {
  it("spec örneğini doğrular: 28×42 in @150 DPI = 4200×6300, @300 = 8400×12600", () => {
    expect(requiredPixels(28, 42, 150)).toEqual({ widthPx: 4200, heightPx: 6300 });
    expect(requiredPixels(28, 42, 300)).toEqual({ widthPx: 8400, heightPx: 12600 });
  });
  it("oran uyuşmazlığını esnetme gerektirdiği için işaretler", () => {
    const r = checkResolution(4200, 4200, 28, 42, 150);
    expect(r.aspectOk).toBe(false);
    expect(r.meetsMinimum).toBe(false);
  });
  it("yeterli çözünürlüğü kabul eder", () => {
    const r = checkResolution(4200, 6300, 28, 42, 150);
    expect(r.effectiveDpi).toBe(150);
    expect(r.meetsMinimum && r.aspectOk).toBe(true);
  });
});

const o = (date: string, isSample: boolean, rev: number, profit: number | null, origin: Order["origin"] = "REAL"): Order => ({
  id: Math.random().toString(),
  externalOrderId: null,
  orderedAt: `${date}T12:00:00Z`,
  isSample,
  grossRevenue: rev,
  netRevenue: null,
  contributionProfit: profit,
  currency: "USD",
  origin,
});

describe("Dashboard metrikleri", () => {
  const today = new Date("2026-12-03T00:00:00Z");
  const orders = [o("2026-12-03", false, 150, 50), o("2026-12-02", true, 8, 3), o("2026-11-20", false, 200, 70), o("2026-10-01", false, 100, 20)];

  it("numune siparişlerini tam boydan ayırır", () => {
    const w = orderWindow(orders, today, 7);
    expect(w.fullSizeOrders).toBe(1);
    expect(w.sampleOrders).toBe(1);
    expect(w.avgDailyFullSize).toBeCloseTo(1 / 7, 2);
  });

  it("katkı kârı eksik siparişte toplamı uydurmaz", () => {
    const w = orderWindow([...orders, o("2026-12-01", false, 90, null)], today, 7);
    expect(w.contributionProfit).toBeNull();
    expect(w.ordersMissingProfit).toBe(1);
  });

  it("ziyaret verisi yoksa conversion rate null döner (sıfır değil)", () => {
    const t = trafficWindow([], orders, today, 30);
    expect(t.visits).toBeNull();
    expect(t.conversionRatePct).toBeNull();
    expect(t.roas).toBeNull();
  });

  it("7 günlük hareketli ortalamayı hesaplar", () => {
    const s = dailySeries(orders, today, 7);
    expect(s).toHaveLength(7);
    expect(s[6].full).toBe(1);
    expect(s[6].ma7).toBeCloseTo(1 / 7, 2);
  });
});

describe("Yayın hazırlığı ve iddia koruması", () => {
  it("doğrulanmamış malzeme/ölçü varken yayına hazır demez", () => {
    const r = checkReadyToPublish({
      artworkVerified: true,
      productTypeVerified: true,
      sizes: [{ label: "Mural 96 × 72 in", verification: "PENDING_PARTNER" }],
      materials: [{ name: "Peel & Stick", verification: "VERIFIED" }],
      requiredMockupsChecked: true,
      seoValidated: true,
      variantsValidated: true,
      pricingChecked: true,
      unverifiedClaims: [],
    });
    expect(r.ready).toBe(false);
    expect(r.checks.find((c) => c.key === "sizes")!.passed).toBe(false);
  });

  it("onaylanmamış üretim iddialarını tespit eder", () => {
    const text = "Our PVC-free, eco-friendly peel and stick wallpaper is waterproof. Made in USA.";
    expect(findUnverifiedClaims(text, ["pvc-free"]).sort()).toEqual(["eco-friendly", "made in usa", "waterproof"]);
  });

  it("yayın ve ölçekleme kullanıcı onayı gerektirir", () => {
    expect(requiresUserApproval("PUBLISHED")).toBe(true);
    expect(requiresUserApproval("DESIGN_PENDING")).toBe(false);
  });
});
