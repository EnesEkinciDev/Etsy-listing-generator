import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { analyzeSeams, type RawImage } from "@/lib/domain/seam";

vi.mock("server-only", () => ({}));
const { runPrintQc, renderRepeatPreview } = await import("@/lib/services/print-qc");

/** Periyodik (kesintisiz) doku: sin/cos, karo kenarında tam devam eder. */
function periodic(w: number, h: number): RawImage {
  const data = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = 128 + 60 * Math.sin((2 * Math.PI * x) / w) + 60 * Math.cos((2 * Math.PI * 2 * y) / h);
      const i = (y * w + x) * 3;
      data[i] = data[i + 1] = data[i + 2] = Math.max(0, Math.min(255, Math.round(v)));
    }
  return { data, width: w, height: h, channels: 3 };
}

/** Kesintisiz olmayan: soldan sağa ve yukarıdan aşağı doğrusal gradyan. */
function gradient(w: number, h: number): RawImage {
  const data = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      data[i] = Math.round((x / (w - 1)) * 255);
      data[i + 1] = Math.round((y / (h - 1)) * 255);
      data[i + 2] = 90;
    }
  return { data, width: w, height: h, channels: 3 };
}

describe("Seam analizi", () => {
  it("periyodik doku seamless kabul edilir", () => {
    const r = analyzeSeams(periodic(120, 180));
    expect(r.passed).toBe(true);
    expect(r.horizontal.score).toBeGreaterThan(80);
  });

  it("gradyan karo kenarlarında kesinti verir", () => {
    const r = analyzeSeams(gradient(120, 180));
    expect(r.horizontal.passed).toBe(false);
    expect(r.vertical.passed).toBe(false);
    expect(r.passed).toBe(false);
  });

  it("half-drop: yarım karo kaydırmalı devamlılığı doğru değerlendirir", () => {
    // Yalnızca dikey yönde periyodik, yatay sınırda y ekseninde h/2 kaydırmayla devam eden desen
    const w = 100;
    const h = 160;
    const data = new Uint8Array(w * h * 3);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        // x ilerledikçe faz h/2 kayar: x=w'de (bir sonraki karo) y-h/2 ile aynı değer
        const v = 128 + 100 * Math.sin((2 * Math.PI * (y + (x / w) * (h / 2))) / h);
        const i = (y * w + x) * 3;
        data[i] = data[i + 1] = data[i + 2] = Math.round(v);
      }
    const img = { data, width: w, height: h, channels: 3 };
    expect(analyzeSeams(img, "HALF_DROP").horizontal.passed).toBe(true);
    expect(analyzeSeams(img, "STRAIGHT").horizontal.passed).toBe(false);
  });
});

async function png(img: RawImage) {
  return sharp(Buffer.from(img.data), { raw: { width: img.width, height: img.height, channels: 3 } }).png().toBuffer();
}

describe("Baskı QC servisi", () => {
  it("yetersiz DPI ve oran uyumsuzluğunu kritik işaretler, görsel kontrolü her zaman ister", async () => {
    const data = await png(gradient(200, 200));
    const out = await runPrintQc({
      data,
      seamless: true,
      repeatType: "STRAIGHT",
      target: { widthIn: 28, heightIn: 42, source: "test", verified: false },
      minimumDpi: { value: 150, source: "VARSAYIM", verified: false },
      colorProfileRequirement: null,
    });
    const by = Object.fromEntries(out.map((r) => [r.checkName, r]));
    expect(by.EFFECTIVE_DPI.passed).toBe(false);
    expect(by.EFFECTIVE_DPI.details.requiredPx).toBe("4200 × 6300");
    expect(by.ASPECT_RATIO.passed).toBe(false);
    expect(by.SEAM_HORIZONTAL.passed).toBe(false);
    expect(by.COLOR_PROFILE.passed).toBeNull();
    expect(by.VISUAL_REVIEW_REQUIRED.passed).toBeNull();
  });

  it("uygun dosyada seam ve DPI geçer; mural için seam kontrolü yapılmaz", async () => {
    const data = await png(periodic(600, 900));
    const seamless = await runPrintQc({
      data,
      seamless: true,
      repeatType: "STRAIGHT",
      target: { widthIn: 2, heightIn: 3, source: "test", verified: true },
      minimumDpi: { value: 150, source: "test", verified: true },
      colorProfileRequirement: null,
    });
    expect(seamless.filter((r) => r.passed === false)).toEqual([]);
    const mural = await runPrintQc({ data, seamless: false, repeatType: null, target: null, minimumDpi: { value: 150, source: "x", verified: false }, colorProfileRequirement: null });
    expect(mural.some((r) => r.checkName.startsWith("SEAM_"))).toBe(false);
    expect(mural.find((r) => r.checkName === "PHYSICAL_SIZE")?.passed).toBeNull();
  });

  it("n×n tekrar önizlemesi doğru boyutta üretilir (half-drop dahil)", async () => {
    const data = await png(periodic(100, 150));
    for (const rt of ["STRAIGHT", "HALF_DROP", "BRICK"] as const) {
      const out = await renderRepeatPreview(data, 3, rt, 100);
      const meta = await sharp(out).metadata();
      expect([meta.width, meta.height]).toEqual([300, 450]);
    }
  });
});
