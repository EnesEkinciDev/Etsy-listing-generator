import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import {
  applyH,
  compositeWall,
  computeCrop,
  isConvexQuad,
  lightFactors,
  maskCoverage,
  measureFidelity,
  muralPixelsPerInch,
  panelLines,
  patternCoord,
  perspectiveReport,
  quadToUnit,
  rasterizeMask,
  unitToQuad,
  type PixelImage,
  type Quad,
  type TileMapping,
} from "@/lib/domain/mockup";
import { detectStyleProfile, generateRoomPrompt, stylingFor, suggestScenes } from "@/lib/domain/mockup-scenes";
import type { MockupParams, TemplateSnapshot } from "@/lib/domain/mockup-records";

vi.mock("server-only", () => ({}));
const { renderMockup, rectifyMockup, outputGeometry } = await import("@/lib/services/mockup-render");

/** Dört renkli dama karo: her çeyrek farklı renk, yön ve konum ayırt edilebilir. */
function quadrantTile(w: number, h: number): PixelImage {
  const data = new Uint8Array(w * h * 3);
  const colors = [
    [200, 40, 40],
    [40, 160, 60],
    [40, 60, 200],
    [230, 200, 60],
  ];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = colors[(y < h / 2 ? 0 : 2) + (x < w / 2 ? 0 : 1)];
      data.set(c, (y * w + x) * 3);
    }
  return { data, width: w, height: h, channels: 3 };
}

const flatRoom = (w: number, h: number, v = 235) => new Uint8Array(w * h * 3).fill(v);
const pixel = (img: { data: ArrayLike<number> }, w: number, x: number, y: number, ch = 3) => [0, 1, 2].map((c) => img.data[(y * w + x) * ch + c]);

describe("perspektif geometrisi", () => {
  const q: Quad = [
    [100, 50],
    [500, 80],
    [520, 400],
    [90, 430],
  ];
  it("homografi köşeleri birim kareye ve geri eşler", () => {
    const H = unitToQuad(q)!;
    const Hi = quadToUnit(q)!;
    expect(applyH(H, 1, 1)[0]).toBeCloseTo(520, 6);
    expect(applyH(H, 0, 1)[1]).toBeCloseTo(430, 6);
    const [s, t] = applyH(Hi, ...applyH(H, 0.3, 0.7));
    expect(s).toBeCloseTo(0.3, 6);
    expect(t).toBeCloseTo(0.7, 6);
  });
  it("kendini kesen dörtgeni reddeder", () => {
    expect(isConvexQuad(q)).toBe(true);
    expect(isConvexQuad([q[0], q[2], q[1], q[3]])).toBe(false);
    expect(perspectiveReport(q).convex).toBe(true);
  });
  it("kırpma görsel içinde kalır ve oranı korur", () => {
    const c = computeCrop(1536, 1024, 4 / 3, { centerX: null, centerY: null, zoom: 1 }, [1400, 500]);
    expect(c.x + c.w).toBeLessThanOrEqual(1536);
    expect(c.w / c.h).toBeCloseTo(4 / 3, 2);
    const sq = computeCrop(1536, 1024, 1, { centerX: 0.9, centerY: 0.5, zoom: 1 }, null);
    expect(sq).toEqual({ x: 512, y: 0, w: 1024, h: 1024 });
  });
});

describe("maske", () => {
  it("dörtgeni doldurur, mobilya poligonunu çıkarır", () => {
    const wall = rasterizeMask(100, 100, [
      [0, 0],
      [100, 0],
      [100, 100],
      [0, 100],
    ]);
    expect(maskCoverage(wall)).toBeCloseTo(1, 3);
    const m = rasterizeMask(
      100,
      100,
      [
        [0, 0],
        [100, 0],
        [100, 100],
        [0, 100],
      ],
      [
        [
          [0, 50],
          [100, 50],
          [100, 100],
          [0, 100],
        ],
      ],
    );
    expect(maskCoverage(m)).toBeCloseTo(0.5, 2);
    expect(m[10 * 100 + 10]).toBe(255);
    expect(m[80 * 100 + 10]).toBe(0);
  });
});

describe("desen eşleme", () => {
  const base: TileMapping = { kind: "TILE", repeatWidthIn: 20, repeatHeightIn: 20, repeatType: "STRAIGHT", scale: 1, offsetXIn: 0, offsetYIn: 0 };
  it("straight tekrar fiziksel ölçüyle sarar", () => {
    expect(patternCoord(base, 5, 5, 200, 200)).toEqual([50, 50]);
    expect(patternCoord(base, 25, 5, 200, 200)).toEqual([50, 50]);
  });
  it("half-drop'ta tek sütunlar yarım karo kayar", () => {
    const m = { ...base, repeatType: "HALF_DROP" as const };
    expect(patternCoord(m, 5, 5, 200, 200)).toEqual([50, 50]);
    expect(patternCoord(m, 25, 5, 200, 200)).toEqual([50, 150]);
  });
  it("brick'te tek satırlar yarım karo kayar", () => {
    const m = { ...base, repeatType: "BRICK" as const };
    expect(patternCoord(m, 5, 25, 200, 200)).toEqual([150, 50]);
  });
  it("mural kompozisyon dışında yeni alan üretmez", () => {
    const m = { kind: "MURAL" as const, muralWidthIn: 100, muralHeightIn: 50, scale: 1, offsetXIn: 0, offsetYIn: 0 };
    expect(patternCoord(m, 120, 10, 1000, 500, 10)).toBeNull();
  });
  it("mural oranı uyuşmuyorsa esnetmek yerine hata verir", () => {
    const m = { kind: "MURAL" as const, muralWidthIn: 96, muralHeightIn: 72, scale: 1, offsetXIn: 0, offsetYIn: 0 };
    expect(() => muralPixelsPerInch(m, 2000, 1000, { widthIn: 96, heightIn: 72 })).toThrow(/esnetilmez/);
    const ok = muralPixelsPerInch({ ...m, muralWidthIn: 96, muralHeightIn: 48 }, 2000, 1000, { widthIn: 96, heightIn: 72 });
    expect(ok.approximate).toBe(false);
  });
  it("panel çizgileri panel genişliğine göre", () => {
    const q: Quad = [
      [0, 0],
      [840, 0],
      [840, 400],
      [0, 400],
    ];
    expect(panelLines(q, { widthIn: 84, heightIn: 40 }, 28)).toHaveLength(2);
  });
});

describe("compositing ve sadakat", () => {
  const W = 200;
  const H = 200;
  const tile = quadrantTile(100, 100);
  const quad: Quad = [
    [0, 0],
    [W, 0],
    [W, H],
    [0, H],
  ];
  const mapping: TileMapping = { kind: "TILE", repeatWidthIn: 10, repeatHeightIn: 10, repeatType: "STRAIGHT", scale: 1, offsetXIn: 0, offsetYIn: 0 };
  const mask = rasterizeMask(W, H, quad);

  it("cepheden düzlemde karo birebir döşenir (motif yönü korunur)", () => {
    const res = compositeWall({ width: W, height: H, room: flatRoom(W, H), roomChannels: 3, mask, light: null, quad, wall: { widthIn: 20, heightIn: 20 }, pattern: tile, mapping, outChannels: 3 });
    expect(pixel(res, W, 25, 25)).toEqual([200, 40, 40]);
    expect(pixel(res, W, 75, 25)).toEqual([40, 160, 60]);
    expect(pixel(res, W, 125, 175)).toEqual([40, 60, 200]);
    expect(pixel(res, W, 175, 175)).toEqual([230, 200, 60]);
  });

  it("ışık katmanı desen pikselini değiştirmez; sadakat ölçümü onu çıkarır", () => {
    const room = flatRoom(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) room.fill(150 + Math.round((x / W) * 80), (y * W + x) * 3, (y * W + x) * 3 + 3);
    const grey = new Uint8Array(W * H).map((_, i) => room[i * 3]);
    const light = lightFactors(grey, 1, mask, 0.6);
    const res = compositeWall({ width: W, height: H, room, roomChannels: 3, mask, light, quad, wall: { widthIn: 20, heightIn: 20 }, pattern: tile, mapping, outChannels: 3 });
    const out = { data: res.data, width: W, height: H, channels: 3 };
    const fid = measureFidelity(out, mask, light, quad, { widthIn: 20, heightIn: 20 }, tile, mapping, 40);
    expect(fid.samples).toBeGreaterThan(500);
    expect(fid.meanAbsDiff).toBeLessThan(3);
    // Yeniden renklendirilmiş çıktı ciddi uyumsuzluk verir
    const recolored = new Uint8Array(res.data).map((v, i) => (i % 3 === 0 ? 255 - v : v));
    const bad = measureFidelity({ ...out, data: recolored }, mask, light, quad, { widthIn: 20, heightIn: 20 }, tile, mapping, 40);
    expect(bad.meanAbsDiff).toBeGreaterThan(30);
  });
});

describe("sahne kütüphanesi ve oda prompt'u", () => {
  const p = { id: "p1", name: "Midnight Fern", productType: "SEAMLESS_WALLPAPER" as const, designStyle: "dark botanical", targetRoom: "dining room", primaryKeyword: "dark botanical wallpaper" };
  it("ürüne göre sahne önerir ve her zaman yakın çekim ekler", () => {
    expect(detectStyleProfile(p)).toBe("DARK_BOTANICAL");
    const s = suggestScenes(p);
    expect(s[0].scene).toBe("EUROPEAN_DINING_ROOM");
    expect(s.at(-1)!.scene).toBe("ARCHITECTURAL_CLOSE_UP");
    expect(s.length).toBeLessThanOrEqual(5);
    expect(detectStyleProfile({ ...p, name: "Bunny Meadow", designStyle: "soft", targetRoom: "nursery", primaryKeyword: null })).toBe("NURSERY");
  });
  it("boş oda prompt'u deseni tarif etmez", () => {
    const r = generateRoomPrompt({ productId: "p1", productType: "SEAMLESS_WALLPAPER", scene: "EUROPEAN_DINING_ROOM", style: "DARK_BOTANICAL", format: "LANDSCAPE_4_3" });
    expect(r.prompt).toMatch(/completely blank/);
    expect(r.prompt).not.toMatch(/fern/i);
    expect(r.negativePrompt).toMatch(/wallpaper/);
    expect(r.notes.join(" ")).toMatch(/gerçek kurulum fotoğrafı/);
  });
  it("farklı ürünlerde farklı stil kombinasyonu", () => {
    const a = stylingFor("a", "AMERICAN_LIVING_ROOM", "LIGHT_BOTANICAL").join();
    const variants = new Set(["b", "c", "d", "e", "f"].map((id) => stylingFor(id, "AMERICAN_LIVING_ROOM", "LIGHT_BOTANICAL").join()));
    variants.add(a);
    expect(variants.size).toBeGreaterThan(1);
  });
});

describe("sunucu render + mockup QC", () => {
  const snapshot: TemplateSnapshot = {
    templateId: "t1",
    roomImageSha256: null,
    roomSource: "AI_GENERATED",
    wallQuad: [
      [160, 90],
      [1380, 120],
      [1370, 900],
      [170, 930],
    ],
    wallPolygon: null,
    occlusionPolygons: [
      [
        [500, 760],
        [1000, 760],
        [1000, 1024],
        [500, 1024],
      ],
    ],
    wallWidthIn: 120,
    wallHeightIn: 96,
    wallDimsApproximate: false,
  };
  const params: MockupParams = {
    role: "HERO",
    format: "LANDSCAPE_4_3",
    scale: 1,
    offsetXIn: 0,
    offsetYIn: 0,
    lightingIntensity: 0.5,
    crop: { centerX: null, centerY: null, zoom: 1 },
    muralWidthIn: null,
    muralHeightIn: null,
    muralSizeId: null,
  };

  it("3200×2400 sRGB JPEG üretir, sadakat testi geçer, AI oda bildirimi kaydedilir", async () => {
    const room = await sharp({ create: { width: 1536, height: 1024, channels: 3, background: { r: 236, g: 230, b: 220 } } }).png().toBuffer();
    const t = quadrantTile(400, 400);
    const pattern = await sharp(Buffer.from(t.data), { raw: { width: 400, height: 400, channels: 3 } }).png().toBuffer();
    const started = Date.now();
    const res = await renderMockup({
      room,
      pattern,
      template: snapshot,
      mapping: { kind: "TILE", repeatWidthIn: 27, repeatHeightIn: 27, repeatType: "HALF_DROP", scale: 1, offsetXIn: 0, offsetYIn: 0 },
      params,
      aiRoom: true,
      scaleNotes: [],
    });
    expect(Date.now() - started).toBeLessThan(20_000);
    expect([res.width, res.height]).toEqual([3200, 2400]);
    const meta = await sharp(res.jpeg).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.icc).toBeTruthy();
    const by = Object.fromEntries(res.checks.map((c) => [c.checkName, c]));
    expect(by.SOURCE_FIDELITY.passed).toBe(true);
    expect(by.SOURCE_FIDELITY.severity).toBe("INFO");
    expect(by.ROOM_SOURCE_DISCLOSURE.details.aiRoom).toBe(true);
    expect(by.VISUAL_REVIEW_REQUIRED.passed).toBeNull();
    expect(by.PATTERN_REPEAT_SCALE.details.approximateScale).toBe(false);
    expect(res.severe).toBe(0);
    expect(res.approximateScale).toBe(false);

    const g = outputGeometry(snapshot, 1536, 1024, params);
    const flat = await rectifyMockup(res.jpeg, g.quad, { widthIn: 120, heightIn: 96 }, 300);
    expect((await sharp(flat).metadata()).width).toBe(300);
  }, 60_000);

  it("mural oranı seçilen ölçüyle uyuşmazsa render reddedilir", async () => {
    const room = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#eeeeee" } }).png().toBuffer();
    const mural = await sharp({ create: { width: 1000, height: 500, channels: 3, background: "#336633" } }).png().toBuffer();
    await expect(
      renderMockup({
        room,
        pattern: mural,
        template: { ...snapshot, wallQuad: [
          [100, 100],
          [700, 100],
          [700, 500],
          [100, 500],
        ], occlusionPolygons: [] },
        mapping: { kind: "MURAL", muralWidthIn: 96, muralHeightIn: 72, scale: 1, offsetXIn: 0, offsetYIn: 0 },
        params: { ...params, format: "SQUARE_1_1" },
        aiRoom: false,
        scaleNotes: [],
      }),
    ).rejects.toThrow(/esnetilmez/);
  });
});
