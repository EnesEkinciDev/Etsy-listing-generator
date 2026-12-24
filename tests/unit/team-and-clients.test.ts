import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { csvToObjects, parseCsv } from "@/lib/csv";
import {
  canUseModule,
  isPathAllowed,
  landingPath,
  normalizeModules,
  pickActiveWorkspace,
  requirementFor,
  MODULE_KEYS,
} from "@/lib/domain/access";
import { detectSource, monthlyOrderSummary, normalizeHeader, orderProgress, parseClientOrderRows, parseMoney, parseSaleDate, statusCounts, toPeriodMonth } from "@/lib/domain/client-orders";
import { isXlsx, readXlsxFirstSheet } from "@/lib/xlsx";

const parse = (csv: string) => {
  const [header] = parseCsv(csv);
  return parseClientOrderRows(csvToObjects(csv), header);
};

describe("Ekip yetkileri", () => {
  const editor = { role: "EDITOR" as const, modules: ["products" as const, "listings" as const] };

  it("yolları modüllere eşler", () => {
    expect(requirementFor("/")).toEqual({ kind: "module", module: "dashboard" });
    expect(requirementFor("/products/abc")).toEqual({ kind: "module", module: "products" });
    expect(requirementFor("/settings/integrations")).toEqual({ kind: "module", module: "settings" });
    expect(requirementFor("/api/listings/x")).toEqual({ kind: "module", module: "listings" });
    expect(requirementFor("/admin")).toEqual({ kind: "admin" });
    expect(requirementFor("/portal/orders")).toEqual({ kind: "portal" });
    expect(requirementFor("/erisim-yok")).toEqual({ kind: "open" });
    // önek çakışması: /productsx ürünler modülü değildir
    expect(requirementFor("/productsx")).toEqual({ kind: "module", module: "dashboard" });
  });

  it("sahip her şeyi, düzenleyici yalnızca atanan modülleri açar", () => {
    const owner = { role: "OWNER" as const, modules: ["products" as const] };
    expect(MODULE_KEYS.every((m) => canUseModule(owner, m))).toBe(true);
    expect(isPathAllowed(owner, "/admin")).toBe(true);
    expect(isPathAllowed(editor, "/products/1")).toBe(true);
    expect(isPathAllowed(editor, "/pricing")).toBe(false);
    expect(isPathAllowed(editor, "/settings/integrations")).toBe(false);
    expect(isPathAllowed(editor, "/admin")).toBe(false);
    expect(isPathAllowed({ role: "VIEWER", modules: null }, "/pricing")).toBe(true);
    expect(isPathAllowed({ role: "VIEWER", modules: null }, "/admin")).toBe(false);
    expect(isPathAllowed(null, "/products")).toBe(false);
  });

  it("yetkisiz kullanıcı ilk izinli modüle yönlenir", () => {
    expect(landingPath(editor)).toBe("/products");
    expect(landingPath({ role: "EDITOR", modules: [] })).toBe("/erisim-yok");
  });

  it("modül listesi temizlenir; hepsi seçiliyse null (= tümü)", () => {
    expect(normalizeModules(["listings", "hack", "products"])).toEqual(["products", "listings"]);
    expect(normalizeModules([...MODULE_KEYS])).toBeNull();
  });

  it("etkin mağaza: çerez → sabitlenen → en eski", () => {
    const m = [
      { workspaceId: "b", createdAt: "2026-12-04" },
      { workspaceId: "a", createdAt: "2026-12-01" },
    ];
    expect(pickActiveWorkspace(m, "b", undefined)?.workspaceId).toBe("b");
    expect(pickActiveWorkspace(m, "zzz", "b")?.workspaceId).toBe("b");
    expect(pickActiveWorkspace(m, undefined, undefined)?.workspaceId).toBe("a");
    expect(pickActiveWorkspace([], "a", undefined)).toBeNull();
    // Seçim yoksa 3D figür mağazası, daha yeni olsa da duvar kâğıdından önce açılır; açık seçim ve sabitleme üstündür.
    const mixed = [
      { workspaceId: "w", createdAt: "2026-01-01", businessType: "WALLPAPER_POD" as const },
      { workspaceId: "f", createdAt: "2026-02-01", businessType: "FIGURE_3D" as const },
    ];
    expect(pickActiveWorkspace(mixed, undefined, undefined)?.workspaceId).toBe("f");
    expect(pickActiveWorkspace(mixed, "w", undefined)?.workspaceId).toBe("w");
    expect(pickActiveWorkspace(mixed, undefined, "w")?.workspaceId).toBe("w");
  });
});

describe("Etsy sipariş dosyası", () => {
  const ITEMS = [
    "Sale Date,Item Name,Buyer,Quantity,Price,Item Total,Currency,Transaction ID,Listing ID,Date Shipped,Ship Name,Ship Address1,Ship Address2,Ship City,Ship State,Ship Zipcode,Ship Country,Order ID,Variations,SKU",
    '11/03/26,"Kratos Figure, Hand Painted",b1,1,88.00,88.00,USD,4011,1700,,Jane Doe,12 Elm St,,Austin,TX,78701,United States,3600,"Finish: Painted, Size: 12 inch",MD-0001',
    "11/15/2026,Athena Bust,b2,2,76.00,\"$1,152.00\",USD,4012,1701,11/20/26,John Roe,5 Oak Ave,,Denver,CO,80202,United States,3601,,MD-0002",
    "11/15/2026,Athena Bust,b2,2,76.00,152.00,USD,4012,1701,11/20/26,John Roe,5 Oak Ave,,Denver,CO,80202,United States,3601,,MD-0002",
  ].join("\n");

  it("Order Items CSV'sini tanır ve satırları çevirir; aynı dosyadaki tekrar atlanır", () => {
    const r = parse(ITEMS);
    expect(r.source).toBe("ETSY_ORDER_ITEMS");
    expect(r.errors).toEqual([]);
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0]).toMatchObject({
      dedupeKey: "T:4011",
      externalOrderId: "3600",
      saleDate: "2026-11-03",
      itemName: "Kratos Figure, Hand Painted",
      variations: "Finish: Painted, Size: 12 inch",
      quantity: 1,
      itemTotal: 88,
      shipCity: "Austin",
      shipZip: "78701",
    });
    expect(r.rows[1]).toMatchObject({ itemTotal: 1152, dateShipped: "2026-11-20", quantity: 2 });
  });

  it("Orders CSV'sini tanır (ürün adı yok, sipariş başına bir satır)", () => {
    const csv = ["Sale Date,Order ID,Full Name,Number of Items,Street 1,Ship City,Ship State,Ship Zipcode,Ship Country,Currency,Order Value,Order Total", "12/01/26,3700,Ann Lee,3,1 Main,Reno,NV,89501,United States,USD,200,214.50"].join("\n");
    const r = parse(csv);
    expect(r.source).toBe("ETSY_ORDERS");
    expect(r.rows[0]).toMatchObject({ dedupeKey: "O:3700", itemName: null, quantity: 3, itemTotal: 214.5, shipName: "Ann Lee", shipAddress1: "1 Main" });
  });

  it("tanınmayan dosyayı ve hatalı satırları reddeder; eksik tutar 0 değil null olur", () => {
    expect(parse("foo,bar\n1,2").errors[0]).toMatch(/tanınmadı/);
    const bad = parse(["order_id,sale_date,item_name,quantity,item_total", "1,13/45/26,X,1,10", "2,2026-11-02,Y,0,abc", ",2026-11-02,Z,1,1"].join("\n"));
    expect(bad.source).toBe("MANUAL");
    expect(bad.errors.length).toBe(4);
    const ok = parse(["order_id,sale_date,item_name,quantity,item_total", "9,2026-11-02,Y,,"].join("\n"));
    expect(ok.rows[0]).toMatchObject({ quantity: null, itemTotal: null });
  });

  it("tarih ve para biçimleri", () => {
    expect(parseSaleDate("12/05/26")).toBe("2026-12-05");
    expect(parseSaleDate("2026-12-05T10:00:00")).toBe("2026-12-05");
    expect(parseSaleDate("46361")).toBe("2026-12-05");
    expect(parseSaleDate("02/30/26")).toBe("invalid");
    expect(parseSaleDate(null)).toBeNull();
    expect(parseMoney("$1,234.567")).toBe(1234.57);
    expect(parseMoney("")).toBeNull();
    expect(parseMoney("12a")).toBe("invalid");
    expect(toPeriodMonth("2026-11")).toBe("2026-11-01");
    expect(toPeriodMonth("2026-13")).toBeNull();
  });

  it("aylık özet: iptaller hariç, tutar yoksa null", () => {
    const s = monthlyOrderSummary([
      { saleDate: "2026-11-03", externalOrderId: "1", quantity: 1, itemTotal: 88, status: "RECEIVED" },
      { saleDate: "2026-11-04", externalOrderId: "1", quantity: 2, itemTotal: 10.1, status: "SHIPPED" },
      { saleDate: "2026-11-05", externalOrderId: "2", quantity: 1, itemTotal: 50, status: "CANCELLED" },
      { saleDate: "2026-10-01", externalOrderId: "3", quantity: null, itemTotal: null, status: "RECEIVED" },
    ]);
    expect(s).toEqual([
      { month: "2026-11", orders: 1, items: 3, total: 98.1, due: null, unpriced: 2 },
      { month: "2026-10", orders: 1, items: 1, total: null, due: null, unpriced: 1 },
    ]);
  });

  it("Excel (.xlsx) dosyasını okur: tarih seri sayısı ve metin tarihleri", () => {
    const buf = readFileSync(path.resolve(__dirname, "../fixtures/etsy-order-items.xlsx"));
    expect(isXlsx(buf)).toBe(true);
    const table = readXlsxFirstSheet(buf);
    expect(detectSource(table[0])).toBe("ETSY_ORDER_ITEMS");
    const keys = table[0].map(normalizeHeader);
    const objects = table.slice(1).map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])));
    const r = parseClientOrderRows(objects, table[0]);
    expect(r.errors).toEqual([]);
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0]).toMatchObject({ saleDate: "2026-11-03", itemName: "Kratos Figure 3D Printed & Hand Painted", itemTotal: 88, shipZip: "78701", transactionId: "4011111111" });
    expect(r.rows[1]).toMatchObject({ saleDate: "2026-11-15", dateShipped: "2026-11-20", itemTotal: 152, quantity: 2 });
  });

  it("bozuk Excel dosyası anlaşılır hata verir", () => {
    expect(() => readXlsxFirstSheet(Buffer.from("PK\u0003\u0004 bozuk"))).toThrow(/Excel/);
  });
});

describe("Sipariş durumu adımları", () => {
  it("boyalı figürde boyama adımı vardır, boyasızda atlanır", () => {
    expect(orderProgress({ status: "PAINTING", finish: "PAINTED" })).toEqual({
      steps: ["RECEIVED", "IN_PRODUCTION", "PAINTING", "PACKED", "SHIPPED", "DELIVERED"],
      index: 2,
    });
    expect(orderProgress({ status: "PACKED", finish: "UNPAINTED" })).toEqual({ steps: ["RECEIVED", "IN_PRODUCTION", "PACKED", "SHIPPED", "DELIVERED"], index: 2 });
  });
  it("bitiş bilinmiyorsa ya da boyasızda elle seçildiyse boyama adımı görünür", () => {
    expect(orderProgress({ status: "RECEIVED", finish: null })?.steps).toContain("PAINTING");
    expect(orderProgress({ status: "PAINTING", finish: "UNPAINTED" })?.index).toBe(2);
  });
  it("iptalin adımı yoktur; sayaç her durumu ayrı sayar", () => {
    expect(orderProgress({ status: "CANCELLED", finish: null })).toBeNull();
    expect(statusCounts([{ status: "PAINTING" }, { status: "PAINTING" }, { status: "DELIVERED" }])).toMatchObject({ PAINTING: 2, DELIVERED: 1, SHIPPED: 0 });
  });
});
