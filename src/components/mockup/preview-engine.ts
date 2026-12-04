"use client";
/**
 * Tarayıcı tarafı önizleme: sunucu render'ı ile AYNI saf fonksiyonları
 * (compositeWall, rasterizeMask, lightFactors) kullanır; yalnızca çözünürlük
 * düşüktür. Export her zaman sunucuda tam çözünürlükte yapılır.
 */
import {
  compositeWall,
  computeCrop,
  lightFactors,
  quadCentroid,
  rasterizeMask,
  toOutput,
  type CropParams,
  type PatternMapping,
  type PixelImage,
  type Pt,
  type Quad,
  type WallSize,
} from "@/lib/domain/mockup";

const cache = new Map<string, Promise<HTMLImageElement>>();

export function loadImage(url: string): Promise<HTMLImageElement> {
  let p = cache.get(url);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Görsel yüklenemedi: ${url}`));
      img.src = url;
    });
    cache.set(url, p);
    p.catch(() => cache.delete(url));
  }
  return p;
}

export function imageToPixels(img: HTMLImageElement | HTMLCanvasElement): PixelImage {
  const w = img instanceof HTMLImageElement ? img.naturalWidth : img.width;
  const h = img instanceof HTMLImageElement ? img.naturalHeight : img.height;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  return { data: ctx.getImageData(0, 0, w, h).data, width: w, height: h, channels: 4 };
}

/** 12 inçlik kalibrasyon ızgarası (şablon editöründe perspektif/ölçek kontrolü için). */
export function calibrationGrid(px = 240): PixelImage {
  const data = new Uint8ClampedArray(px * px * 4);
  for (let y = 0; y < px; y++)
    for (let x = 0; x < px; x++) {
      const i = (y * px + x) * 4;
      const line = x < px / 24 || y < px / 24;
      const half = (x < px / 2) !== (y < px / 2);
      const v = line ? 40 : half ? 205 : 235;
      data[i] = line ? 150 : v;
      data[i + 1] = line ? 40 : v;
      data[i + 2] = line ? 40 : v;
      data[i + 3] = 255;
    }
  return { data, width: px, height: px, channels: 4 };
}

export interface PreviewGeometry {
  wallQuad: Quad;
  wallPolygon: Pt[] | null;
  occlusionPolygons: Pt[][];
  wall: WallSize;
}

export interface PreviewResult {
  imageData: ImageData;
  outQuad: Quad;
  roomOnly: ImageData;
  uncoveredWallRatio: number;
  approximateScale: boolean;
}

/** Önizlemeyi verilen boyutta üretir (format oranında). */
export function renderPreview(
  room: HTMLImageElement,
  pattern: PixelImage,
  geo: PreviewGeometry,
  mapping: PatternMapping,
  opts: { width: number; height: number; crop: CropParams; lightingIntensity: number },
): PreviewResult {
  const W = opts.width;
  const H = opts.height;
  const crop = computeCrop(room.naturalWidth, room.naturalHeight, W / H, opts.crop, quadCentroid(geo.wallQuad));
  const map = (p: Pt) => toOutput(p, crop, W, H);
  const outQuad = geo.wallQuad.map(map) as Quad;

  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(room, crop.x, crop.y, crop.w, crop.h, 0, 0, W, H);
  const roomOnly = ctx.getImageData(0, 0, W, H);

  // Işık katmanı: bulanıklaştırılmış parlaklık (sunucudaki sigma ile orantılı)
  const b = document.createElement("canvas");
  b.width = W;
  b.height = H;
  const bctx = b.getContext("2d", { willReadFrequently: true })!;
  bctx.filter = `grayscale(1) blur(${Math.max(0.5, W / 160)}px)`;
  bctx.drawImage(c, 0, 0);
  const grey = bctx.getImageData(0, 0, W, H).data;

  const mask = rasterizeMask(W, H, (geo.wallPolygon ?? geo.wallQuad).map(map), geo.occlusionPolygons.map((poly) => poly.map(map)), 2);
  const light = lightFactors(grey, 4, mask, opts.lightingIntensity);
  const out = new ImageData(W, H);
  const res = compositeWall(
    { width: W, height: H, room: roomOnly.data, roomChannels: 4, mask, light, quad: outQuad, wall: geo.wall, pattern, mapping, outChannels: 4 },
    out.data,
  );
  return { imageData: out, outQuad, roomOnly, uncoveredWallRatio: res.uncoveredWallRatio, approximateScale: res.approximateScale };
}
