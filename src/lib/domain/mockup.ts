/**
 * Mockup motoru çekirdeği (spec §15–17). Saf fonksiyonlar: hem sunucuda
 * (sharp ile çözülmüş ham piksel) hem tarayıcıda (canvas ImageData) aynı kod
 * çalışır; böylece editör önizlemesi ile export birebir aynı hesaplamayı yapar.
 *
 * Kaynak Desen Kilidi: desen yalnızca ÖRNEKLENİR. Yeniden çizme, genişletme,
 * aynalama, yeniden renklendirme yoktur. Seamless üründe orijinal karo birebir
 * döşenir; mural üründe tek kompozisyon esnetilmeden kırpılır. Işık/gölge, oda
 * görselinden türetilen AYRI bir çarpan katmanıdır.
 */
import type { RepeatType } from "./types";

export type Pt = [number, number];
/** Duvar düzleminin dört köşesi: sol-üst, sağ-üst, sağ-alt, sol-alt. */
export type Quad = [Pt, Pt, Pt, Pt];
/** 3×3 homografi, satır öncelikli. */
export type Mat3 = number[];

export interface PixelImage {
  data: Uint8Array | Uint8ClampedArray | Buffer;
  width: number;
  height: number;
  channels: number;
}

// ───────────────────────────── Geometri ─────────────────────────────

/** 8×8 doğrusal sistemi kısmi pivotlu Gauss eliminasyonuyla çözer. */
function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/** src[i] → dst[i] eşleyen homografi (4 nokta). Dejenere ise null. */
export function homography(src: Pt[], dst: Pt[]): Mat3 | null {
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i];
    const [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const h = solve(A, b);
  return h ? [...h, 1] : null;
}

export function applyH(H: Mat3, x: number, y: number): Pt {
  const w = H[6] * x + H[7] * y + H[8];
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
}

const UNIT: Pt[] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

/** Birim kare (s,t) → görüntüdeki duvar dörtgeni. */
export const unitToQuad = (q: Quad) => homography(UNIT, q);
/** Görüntü pikseli → birim kare (s,t). */
export const quadToUnit = (q: Quad) => homography(q, UNIT);

export function polygonArea(poly: Pt[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a) / 2;
}

export function pointInPolygon([x, y]: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Dörtgen dışbükey ve saat yönünde tutarlı mı (kendini kesmeyen, dejenere olmayan)? */
export function isConvexQuad(q: Quad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = q[i];
    const [bx, by] = q[(i + 1) % 4];
    const [cx, cy] = q[(i + 2) % 4];
    const cross = (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
    if (Math.abs(cross) < 1e-9) return false;
    const s = Math.sign(cross);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return polygonArea(q) > 1;
}

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const angleDeg = (a: Pt, b: Pt) => (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;

export interface PerspectiveReport {
  convex: boolean;
  /** Dikey kenarların düşeyden sapması (derece, en büyüğü). */
  maxVerticalTiltDeg: number;
  /** Sol/sağ kenar uzunluk oranı (≥1). 1 = cepheden. */
  sideRatio: number;
  /** Üst/alt kenar uzunluk oranı (≥1). */
  topBottomRatio: number;
}

export function perspectiveReport(q: Quad): PerspectiveReport {
  const [tl, tr, br, bl] = q;
  const tiltL = Math.abs(90 - Math.abs(angleDeg(tl, bl)));
  const tiltR = Math.abs(90 - Math.abs(angleDeg(tr, br)));
  const l = dist(tl, bl);
  const r = dist(tr, br);
  const t = dist(tl, tr);
  const b = dist(bl, br);
  return {
    convex: isConvexQuad(q),
    maxVerticalTiltDeg: Math.round(Math.max(tiltL, tiltR) * 10) / 10,
    sideRatio: Math.round((Math.max(l, r) / Math.max(1e-9, Math.min(l, r))) * 100) / 100,
    topBottomRatio: Math.round((Math.max(t, b) / Math.max(1e-9, Math.min(t, b))) * 100) / 100,
  };
}

// ───────────────────────────── Kırpma (4:3 / 1:1) ─────────────────────────────

export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CropParams {
  /** Kırpma merkezi, oda görselinin oranı olarak (0–1). null = duvar merkezi. */
  centerX: number | null;
  centerY: number | null;
  /** 1 = hedef oranda sığan en büyük kırpma; >1 yakınlaştırır. */
  zoom: number;
}

export const DEFAULT_CROP: CropParams = { centerX: null, centerY: null, zoom: 1 };

export function quadCentroid(q: Pt[]): Pt {
  return [q.reduce((s, p) => s + p[0], 0) / q.length, q.reduce((s, p) => s + p[1], 0) / q.length];
}

/** Oda görselinden hedef en-boy oranında, görsel sınırları içinde kalan kırpma. */
export function computeCrop(roomW: number, roomH: number, aspect: number, crop: CropParams, wallCenter: Pt | null): CropRect {
  let w = roomW;
  let h = w / aspect;
  if (h > roomH) {
    h = roomH;
    w = h * aspect;
  }
  const z = Math.max(1, Math.min(4, crop.zoom || 1));
  w /= z;
  h /= z;
  const cx = crop.centerX !== null ? crop.centerX * roomW : (wallCenter?.[0] ?? roomW / 2);
  const cy = crop.centerY !== null ? crop.centerY * roomH : (wallCenter?.[1] ?? roomH / 2);
  const x = Math.min(Math.max(0, cx - w / 2), roomW - w);
  const y = Math.min(Math.max(0, cy - h / 2), roomH - h);
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
}

/** Oda koordinatındaki noktayı çıktı koordinatına taşır. */
export function toOutput(p: Pt, crop: CropRect, outW: number, outH: number): Pt {
  return [((p[0] - crop.x) * outW) / crop.w, ((p[1] - crop.y) * outH) / crop.h];
}

// ───────────────────────────── Maske ─────────────────────────────

/**
 * Duvar maskesini (0–255) rasterleştirir: duvar poligonu içi 255, mobilya
 * (occlusion) poligonları içi 0. Kenarlar ss×ss alt örneklemeyle yumuşatılır.
 */
export function rasterizeMask(width: number, height: number, wall: Pt[], occluders: Pt[][] = [], ss = 4): Uint8Array {
  const acc = new Uint16Array(width * height);
  const fill = (poly: Pt[]) => {
    if (poly.length < 3) return;
    for (let sy = 0; sy < height * ss; sy++) {
      const y = (sy + 0.5) / ss;
      const xs: number[] = [];
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i];
        const [xj, yj] = poly[j];
        if (yi > y !== yj > y) xs.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
      }
      xs.sort((a, b) => a - b);
      const row = Math.floor(sy / ss) * width;
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const from = Math.max(0, Math.ceil(xs[k] * ss - 0.5));
        const to = Math.min(width * ss - 1, Math.floor(xs[k + 1] * ss - 0.5));
        for (let sx = from; sx <= to; sx++) {
          acc[row + Math.floor(sx / ss)]++;
        }
      }
    }
  };
  fill(wall);
  const full = ss * ss;
  const out = new Uint8Array(width * height);
  for (let i = 0; i < out.length; i++) out[i] = Math.round((Math.min(full, acc[i]) / full) * 255);
  if (occluders.length) {
    // Occlusion'ı ayrı kapsama ile hesapla ve duvardan çıkar
    const occ = new Uint16Array(width * height);
    for (const poly of occluders) {
      const one = rasterizeMask(width, height, poly, [], ss);
      for (let i = 0; i < occ.length; i++) occ[i] = Math.max(occ[i], one[i]);
    }
    for (let i = 0; i < out.length; i++) out[i] = Math.round((out[i] * (255 - occ[i])) / 255);
  }
  return out;
}

export function maskCoverage(mask: Uint8Array): number {
  let s = 0;
  for (let i = 0; i < mask.length; i++) s += mask[i];
  return s / (255 * mask.length);
}

// ───────────────────────────── Desen eşleme ─────────────────────────────

export interface WallSize {
  widthIn: number;
  heightIn: number;
}

export interface TileMapping {
  kind: "TILE";
  repeatWidthIn: number;
  repeatHeightIn: number;
  repeatType: RepeatType | null;
  /** 1 = fiziksel ölçek. ≠1 ise mockup "yaklaşık ölçek" sayılır. */
  scale: number;
  /** Desenin duvar sol-üst köşesine göre kayması (inç). */
  offsetXIn: number;
  offsetYIn: number;
}

export interface MuralMapping {
  kind: "MURAL";
  /** Muralın fiziksel ölçüsü; bilinmiyorsa null → duvarı kaplayan esnetmesiz kırpma. */
  muralWidthIn: number | null;
  muralHeightIn: number | null;
  scale: number;
  /** Duvarın sol-üst köşesinin mural üzerindeki konumu (inç). */
  offsetXIn: number;
  offsetYIn: number;
}

export type PatternMapping = TileMapping | MuralMapping;

/** Mural pikselinin inç başına yoğunluğu; oran uyuşmazsa hata (esnetme yapılmaz). */
export function muralPixelsPerInch(m: MuralMapping, imgW: number, imgH: number, wall: WallSize): { ppi: number; approximate: boolean } {
  if (m.muralWidthIn && m.muralHeightIn) {
    const px = imgW / m.muralWidthIn;
    const py = imgH / m.muralHeightIn;
    if (Math.abs(px - py) / Math.max(px, py) > 0.02)
      throw new Error(
        `Mural görselinin oranı (${imgW}×${imgH} px) seçilen mural ölçüsüyle (${m.muralWidthIn}×${m.muralHeightIn} in) uyuşmuyor; görsel esnetilmez.`,
      );
    return { ppi: Math.min(px, py) / m.scale, approximate: m.scale !== 1 };
  }
  // Fiziksel ölçü yok: duvarı kaplayan en büyük tek tip ölçek (esnetmesiz, kopyalamasız)
  return { ppi: Math.min(imgW / wall.widthIn, imgH / wall.heightIn) / Math.max(1, m.scale), approximate: true };
}

const fmod = (a: number, n: number) => ((a % n) + n) % n;

/**
 * Duvar üzerindeki inç konumunu (u,v) desen pikseline çevirir. Mural'da
 * kompozisyon dışına düşen nokta null döner (yeni alan üretilmez).
 */
export function patternCoord(m: PatternMapping, u: number, v: number, patW: number, patH: number, muralPpi = 0): Pt | null {
  if (m.kind === "TILE") {
    const rw = m.repeatWidthIn * m.scale;
    const rh = m.repeatHeightIn * m.scale;
    let pu = u + m.offsetXIn;
    let pv = v + m.offsetYIn;
    if (m.repeatType === "HALF_DROP") {
      const col = Math.floor(pu / rw);
      if (fmod(col, 2) === 1) pv -= rh / 2;
    } else if (m.repeatType === "BRICK") {
      const row = Math.floor(pv / rh);
      if (fmod(row, 2) === 1) pu -= rw / 2;
    }
    return [(fmod(pu, rw) / rw) * patW, (fmod(pv, rh) / rh) * patH];
  }
  const x = (u + m.offsetXIn) * muralPpi;
  const y = (v + m.offsetYIn) * muralPpi;
  if (x < 0 || y < 0 || x > patW || y > patH) return null;
  return [x, y];
}

/** Bilineer örnekleme. wrap=true karo kenarında sarar (seamless), false sınırda tutar. */
export function sampleBilinear(img: PixelImage, x: number, y: number, wrap: boolean, out: number[]): void {
  const { width: w, height: h, channels: ch, data } = img;
  const fx = x - 0.5;
  const fy = y - 0.5;
  let x0 = Math.floor(fx);
  let y0 = Math.floor(fy);
  const ax = fx - x0;
  const ay = fy - y0;
  let x1 = x0 + 1;
  let y1 = y0 + 1;
  if (wrap) {
    x0 = fmod(x0, w);
    x1 = fmod(x1, w);
    y0 = fmod(y0, h);
    y1 = fmod(y1, h);
  } else {
    x0 = Math.min(w - 1, Math.max(0, x0));
    x1 = Math.min(w - 1, Math.max(0, x1));
    y0 = Math.min(h - 1, Math.max(0, y0));
    y1 = Math.min(h - 1, Math.max(0, y1));
  }
  const i00 = (y0 * w + x0) * ch;
  const i10 = (y0 * w + x1) * ch;
  const i01 = (y1 * w + x0) * ch;
  const i11 = (y1 * w + x1) * ch;
  for (let c = 0; c < 3; c++) {
    const cc = Math.min(c, ch - 1);
    const top = data[i00 + cc] * (1 - ax) + data[i10 + cc] * ax;
    const bot = data[i01 + cc] * (1 - ax) + data[i11 + cc] * ax;
    out[c] = top * (1 - ay) + bot * ay;
  }
}

// ───────────────────────────── Işık katmanı ─────────────────────────────

/**
 * Boş duvarın parlaklığından ayrı bir ışık çarpanı katmanı üretir:
 * f = 1 + yoğunluk × (L / ortalama − 1). Desen pikseli değişmez; yalnızca bu
 * katmanla çarpılarak odaya yerleşir. `grey` önceden bulanıklaştırılmış olmalı.
 */
export function lightFactors(grey: Uint8Array | Uint8ClampedArray, greyChannels: number, mask: Uint8Array, intensity: number): Float32Array {
  const n = mask.length;
  let sum = 0;
  let cnt = 0;
  for (let i = 0; i < n; i++)
    if (mask[i] > 128) {
      sum += grey[i * greyChannels];
      cnt++;
    }
  const mean = cnt ? sum / cnt : 128;
  const k = Math.max(0, Math.min(1, intensity));
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const f = 1 + k * (grey[i * greyChannels] / Math.max(1, mean) - 1);
    out[i] = Math.max(0.25, Math.min(1.6, f));
  }
  return out;
}

// ───────────────────────────── Compositing ─────────────────────────────

export interface CompositeInput {
  width: number;
  height: number;
  /** Çıktı boyutunda oda pikselleri (RGB veya RGBA). */
  room: Uint8Array | Uint8ClampedArray | Buffer;
  roomChannels: number;
  /** Duvar maskesi (0–255), mobilya hariç. */
  mask: Uint8Array;
  light: Float32Array | null;
  /** Çıktı koordinatında duvar dörtgeni (perspektif). */
  quad: Quad;
  wall: WallSize;
  pattern: PixelImage;
  mapping: PatternMapping;
  /** Çıktı kanal sayısı (3 = RGB sunucu, 4 = RGBA canvas). */
  outChannels: number;
}

export interface CompositeResult {
  data: Uint8Array | Uint8ClampedArray;
  /** Mural'da kompozisyonun yetmediği duvar pikseli oranı (0–1). */
  uncoveredWallRatio: number;
  muralPpi: number | null;
  approximateScale: boolean;
}

export function compositeWall(inp: CompositeInput, target?: Uint8Array | Uint8ClampedArray): CompositeResult {
  const { width: W, height: H, room, roomChannels: rc, mask, light, quad, wall, pattern, mapping, outChannels: oc } = inp;
  const Hinv = quadToUnit(quad);
  if (!Hinv) throw new Error("Duvar köşeleri dejenere; perspektif hesaplanamadı.");
  const out = target ?? new Uint8Array(W * H * oc);
  let muralPpi: number | null = null;
  let approximateScale = mapping.scale !== 1;
  if (mapping.kind === "MURAL") {
    const r = muralPixelsPerInch(mapping, pattern.width, pattern.height, wall);
    muralPpi = r.ppi;
    approximateScale = r.approximate;
  }
  const wrap = mapping.kind === "TILE";
  const px = [0, 0, 0];
  let wallPx = 0;
  let uncovered = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const ri = i * rc;
      const oi = i * oc;
      const a = mask[i];
      let r = room[ri];
      let g = room[ri + 1];
      let b = room[ri + 2];
      if (a > 0) {
        wallPx++;
        // Piksel merkezini birim kareye, oradan duvar inçine taşı
        const w = Hinv[6] * (x + 0.5) + Hinv[7] * (y + 0.5) + Hinv[8];
        const s = (Hinv[0] * (x + 0.5) + Hinv[1] * (y + 0.5) + Hinv[2]) / w;
        const t = (Hinv[3] * (x + 0.5) + Hinv[4] * (y + 0.5) + Hinv[5]) / w;
        const pc = patternCoord(mapping, s * wall.widthIn, t * wall.heightIn, pattern.width, pattern.height, muralPpi ?? 0);
        if (pc) {
          sampleBilinear(pattern, pc[0], pc[1], wrap, px);
          const f = light ? light[i] : 1;
          const al = a / 255;
          r = r * (1 - al) + Math.min(255, px[0] * f) * al;
          g = g * (1 - al) + Math.min(255, px[1] * f) * al;
          b = b * (1 - al) + Math.min(255, px[2] * f) * al;
        } else uncovered++;
      }
      out[oi] = r;
      out[oi + 1] = g;
      out[oi + 2] = b;
      if (oc === 4) out[oi + 3] = 255;
    }
  }
  return { data: out, uncoveredWallRatio: wallPx ? uncovered / wallPx : 0, muralPpi, approximateScale };
}

/** Çıktıda duvarın yaklaşık inç başına piksel yoğunluğu (en yakın kenara göre). */
export function wallPixelsPerInch(q: Quad, wall: WallSize): number {
  const [tl, tr, br, bl] = q;
  return Math.max(dist(tl, tr) / wall.widthIn, dist(bl, br) / wall.widthIn, dist(tl, bl) / wall.heightIn, dist(tr, br) / wall.heightIn);
}

/**
 * Karo için gereken en düşük piksel genişliği: daha büyük karo, örneklemede
 * kayıp olmadan bu boyuta indirilebilir (kaynak dosya değişmez, yalnızca
 * görüntüleme kopyası).
 */
export function requiredTileWidth(q: Quad, wall: WallSize, mapping: TileMapping): number {
  return Math.ceil(wallPixelsPerInch(q, wall) * mapping.repeatWidthIn * mapping.scale * 1.5);
}

// ───────────────────────────── Kalite ölçümleri ─────────────────────────────

export interface FidelityResult {
  /** Karşılaştırılan örnek nokta sayısı. */
  samples: number;
  /** Işık katmanı çıkarıldıktan sonra ortalama mutlak fark (0–255). */
  meanAbsDiff: number;
  /** Kanal başına ortalama işaretli fark (renk kayması). */
  meanShift: [number, number, number];
  /** Ayrı ölçülmüş p95 fark. */
  p95Diff: number;
}

/**
 * Ters perspektif sadakat testi: duvar düzlemindeki düzenli bir ızgarayı
 * çıktı görüntüsüne yansıtır, oradaki pikseli ışık çarpanına bölerek
 * kaynak desendeki karşılığıyla kıyaslar. Yalnızca maskenin tam dolu
 * (mobilyasız) olduğu noktalar sayılır.
 */
export function measureFidelity(
  output: PixelImage,
  mask: Uint8Array,
  light: Float32Array | null,
  quad: Quad,
  wall: WallSize,
  pattern: PixelImage,
  mapping: PatternMapping,
  grid = 80,
): FidelityResult {
  const H = unitToQuad(quad);
  if (!H) throw new Error("Duvar köşeleri dejenere.");
  const muralPpi = mapping.kind === "MURAL" ? muralPixelsPerInch(mapping, pattern.width, pattern.height, wall).ppi : 0;
  const diffs: number[] = [];
  const shift = [0, 0, 0];
  const exp = [0, 0, 0];
  const obs = [0, 0, 0];
  for (let gy = 0; gy < grid; gy++) {
    for (let gx = 0; gx < grid; gx++) {
      const s = (gx + 0.5) / grid;
      const t = (gy + 0.5) / grid;
      const [ox, oy] = applyH(H, s, t);
      const xi = Math.floor(ox);
      const yi = Math.floor(oy);
      if (xi < 1 || yi < 1 || xi >= output.width - 1 || yi >= output.height - 1) continue;
      // Kenar ve mobilya geçişlerinden uzak dur: 3×3 komşuluk tam duvar olmalı
      let full = true;
      for (let dy = -1; dy <= 1 && full; dy++) for (let dx = -1; dx <= 1; dx++) if (mask[(yi + dy) * output.width + xi + dx] < 255) full = false;
      if (!full) continue;
      const pc = patternCoord(mapping, s * wall.widthIn, t * wall.heightIn, pattern.width, pattern.height, muralPpi);
      if (!pc) continue;
      sampleBilinear(pattern, pc[0], pc[1], mapping.kind === "TILE", exp);
      sampleBilinear(output, ox, oy, false, obs);
      const f = light ? light[yi * output.width + xi] : 1;
      let d = 0;
      for (let c = 0; c < 3; c++) {
        // Doygunluğa ulaşmış (255) pikseli ışıkla geri bölmek yanıltır; kıyası ışıklı beklenene göre yap
        const expected = Math.min(255, exp[c] * f);
        const delta = obs[c] - expected;
        shift[c] += delta / Math.max(0.25, f);
        d += Math.abs(delta) / Math.max(0.25, f);
      }
      diffs.push(d / 3);
    }
  }
  const n = diffs.length;
  if (!n) return { samples: 0, meanAbsDiff: NaN, meanShift: [NaN, NaN, NaN], p95Diff: NaN };
  const sorted = [...diffs].sort((a, b) => a - b);
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return {
    samples: n,
    meanAbsDiff: r2(diffs.reduce((a, b) => a + b, 0) / n),
    meanShift: [r2(shift[0] / n), r2(shift[1] / n), r2(shift[2] / n)],
    p95Diff: r2(sorted[Math.min(n - 1, Math.floor(n * 0.95))]),
  };
}

/**
 * Mockup'taki duvarı ters perspektifle düz bir dikdörtgene açar (kaynakla
 * yan yana karşılaştırma için). Çıktı RGB.
 */
export function rectifyWall(output: PixelImage, quad: Quad, outW: number, outH: number): Uint8Array {
  const H = unitToQuad(quad);
  if (!H) throw new Error("Duvar köşeleri dejenere.");
  const res = new Uint8Array(outW * outH * 3);
  const px = [0, 0, 0];
  for (let y = 0; y < outH; y++)
    for (let x = 0; x < outW; x++) {
      const [ox, oy] = applyH(H, (x + 0.5) / outW, (y + 0.5) / outH);
      sampleBilinear(output, ox, oy, false, px);
      const i = (y * outW + x) * 3;
      res[i] = px[0];
      res[i + 1] = px[1];
      res[i + 2] = px[2];
    }
  return res;
}

/** Bölgedeki parlaklık standart sapması (küçük önizlemede motif okunabilirliği). */
export function lumaStdDev(img: PixelImage, mask: Uint8Array | null): number {
  let s = 0;
  let s2 = 0;
  let n = 0;
  const { width: w, height: h, channels: ch, data } = img;
  for (let i = 0; i < w * h; i++) {
    if (mask && mask[i] < 200) continue;
    const l = 0.299 * data[i * ch] + 0.587 * data[i * ch + 1] + 0.114 * data[i * ch + 2];
    s += l;
    s2 += l * l;
    n++;
  }
  if (!n) return 0;
  const m = s / n;
  return Math.round(Math.sqrt(Math.max(0, s2 / n - m * m)) * 100) / 100;
}

/** Nearest-neighbour küçültme (maske için). */
export function downscaleMask(mask: Uint8Array, w: number, h: number, nw: number, nh: number): Uint8Array {
  const out = new Uint8Array(nw * nh);
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) out[y * nw + x] = mask[Math.floor(((y + 0.5) * h) / nh) * w + Math.floor(((x + 0.5) * w) / nw)];
  return out;
}

// ───────────────────────────── Panel çizgileri (yalnızca önizleme) ─────────────────────────────

/** Duvar üzerinde panel birleşim çizgilerinin çıktı koordinatındaki uçları. */
export function panelLines(quad: Quad, wall: WallSize, panelWidthIn: number, offsetXIn = 0): [Pt, Pt][] {
  const H = unitToQuad(quad);
  if (!H || panelWidthIn <= 0) return [];
  const lines: [Pt, Pt][] = [];
  const first = Math.ceil(offsetXIn / panelWidthIn) * panelWidthIn - offsetXIn;
  for (let u = first; u < wall.widthIn - 1e-6; u += panelWidthIn) {
    if (u <= 1e-6) continue;
    const s = u / wall.widthIn;
    lines.push([applyH(H, s, 0), applyH(H, s, 1)]);
  }
  return lines;
}

/** Duvarı kaplamak için gereken panel sayısı (bilgi amaçlı). */
export const panelsNeeded = (wallWidthIn: number, panelWidthIn: number) => (panelWidthIn > 0 ? Math.ceil(wallWidthIn / panelWidthIn) : null);
