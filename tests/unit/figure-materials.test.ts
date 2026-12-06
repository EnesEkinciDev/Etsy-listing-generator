import { describe, expect, it } from "vitest";
import { formatUnitCost, materialUnitCost, usageCost, type FigureMaterial } from "@/lib/domain/figure-materials";
import { sizeCostBreakdown } from "@/lib/domain/figure-sizes";

const mat = (p: Partial<FigureMaterial>): FigureMaterial => ({
  id: "m",
  name: "Resin",
  category: "RESIN",
  unit: "ml",
  packSize: 1000,
  packPrice: 30,
  currency: "USD",
  supplier: null,
  note: null,
  active: true,
  createdAt: "",
  updatedAt: "",
  ...p,
});

describe("3D malzeme listesi", () => {
  it("birim fiyat paket fiyatı / içerik; eksikse null", () => {
    expect(materialUnitCost(mat({}))).toBe(0.03);
    expect(materialUnitCost(mat({ packPrice: null }))).toBeNull();
    expect(materialUnitCost(mat({ packSize: null }))).toBeNull();
    expect(formatUnitCost(0.03, "ml")).toBe("$0.0300 / ml");
    expect(formatUnitCost(2.5, "pcs")).toBe("$2.50 / adet");
  });

  const materials = [mat({ id: "r" }), mat({ id: "p", name: "Acrylic set", category: "PAINT", packSize: 200, packPrice: 24 }), mat({ id: "x", name: "Magnet", unit: "pcs", packSize: 50, packPrice: null })];

  it("kullanım: miktar × birim fiyat toplanır", () => {
    const u = usageCost(
      [
        { id: "1", materialId: "r", quantity: 250 },
        { id: "2", materialId: "p", quantity: 15 },
      ],
      materials,
    );
    expect(u.lines.map((l) => l.amount)).toEqual([7.5, 1.8]);
    expect(u.total).toBe(9.3);
    expect(u.hasUsage).toBe(true);
  });

  it("fiyatı eksik malzeme 0 sayılmaz", () => {
    const u = usageCost([{ id: "1", materialId: "r", quantity: 100 }, { id: "2", materialId: "x", quantity: 2 }], materials);
    expect(u.total).toBeNull();
    expect(u.missing).toEqual(["Magnet"]);
    expect(usageCost([], materials)).toMatchObject({ total: null, hasUsage: false });
  });

  it("boy maliyeti: kullanım varsa elle malzeme tutarının yerine geçer", () => {
    const cost = { finish: "PAINTED" as const, materialCost: 100, printCost: 3, prepCost: 4, paintCost: 20, packagingCost: 2, shippingCost: 8, otherCost: null };
    const withUsage = usageCost([{ id: "1", materialId: "r", quantity: 200 }], materials);
    expect(sizeCostBreakdown(cost, "PAINTED", withUsage).total).toBe(43);
    expect(sizeCostBreakdown(cost, "PAINTED", usageCost([], materials)).total).toBe(137);
    const missing = sizeCostBreakdown(cost, "PAINTED", usageCost([{ id: "1", materialId: "x", quantity: 1 }], materials));
    expect(missing.total).toBeNull();
    expect(missing.missing[0]).toContain("Magnet");
  });
});
