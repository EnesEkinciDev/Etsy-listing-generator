/**
 * Seamless birleşim analizi (spec §14). Ham piksel dizisi üzerinde çalışır.
 *
 * Yöntem: kenar farkını (sol↔sağ sütun, üst↔alt satır) kenara bitişik İÇ
 * sütun/satırların kendi aralarındaki farkla kıyaslar. Oran ≈1 ise birleşim,
 * görselin kendi doku geçişlerinden ayırt edilemez demektir. Piksel skoru tek başına yeterli
 * değildir; sonuç her zaman görsel kontrolle birlikte değerlendirilir.
 */
import type { RepeatType } from "./types";

export interface RawImage {
  data: Uint8Array | Buffer;
  width: number;
  height: number;
  channels: number;
}

export interface SeamMeasure {
  /** Kenar birleşimindeki ortalama piksel farkı (0–255). */
  edgeDiff: number;
  /** Kenara bitişik iç komşu piksel farkının ortalaması (0–255). */
  baselineDiff: number;
  /** edgeDiff / baselineDiff. */
  ratio: number;
  /** 0–100, yüksek = daha kesintisiz. */
  score: number;
  passed: boolean;
}

export interface SeamReport {
  horizontal: SeamMeasure; // sol ↔ sağ kenar (yatay tekrar)
  vertical: SeamMeasure; // üst ↔ alt kenar (dikey tekrar)
  corner: SeamMeasure; // köşe kesişimi
  passed: boolean;
}

/** Oran bu değerin altındaysa birleşim kabul edilebilir sayılır. */
export const SEAM_RATIO_THRESHOLD = 1.6;

const px = (img: RawImage, x: number, y: number, c: number) => img.data[(y * img.width + x) * img.channels + c];

function diff(img: RawImage, x1: number, y1: number, x2: number, y2: number) {
  const ch = Math.min(img.channels, 3);
  let s = 0;
  for (let c = 0; c < ch; c++) s += Math.abs(px(img, x1, y1, c) - px(img, x2, y2, c));
  return s / ch;
}

const mod = (a: number, n: number) => ((a % n) + n) % n;

function measure(edgeDiff: number, baselineDiff: number): SeamMeasure {
  // Düz renkli görsellerde baseline ~0 olur; küçük taban ekleyerek bölmeyi kararlı tut
  const ratio = (edgeDiff + 1) / (baselineDiff + 1);
  const score = Math.max(0, Math.min(100, Math.round(100 - (ratio - 1) * 50)));
  return {
    edgeDiff: Math.round(edgeDiff * 100) / 100,
    baselineDiff: Math.round(baselineDiff * 100) / 100,
    ratio: Math.round(ratio * 100) / 100,
    score,
    passed: ratio <= SEAM_RATIO_THRESHOLD,
  };
}

export function analyzeSeams(img: RawImage, repeatType: RepeatType | null = "STRAIGHT"): SeamReport {
  const { width: w, height: h } = img;
  if (w < 4 || h < 4) throw new Error("Görsel seam analizi için çok küçük.");
  const dropY = repeatType === "HALF_DROP" ? Math.round(h / 2) : 0;
  const shiftX = repeatType === "BRICK" ? Math.round(w / 2) : 0;

  // Yatay tekrar: sağ kenar sütunu, bir sonraki karonun sol kenarına (half-drop'ta h/2 kaymış) değer
  let hEdge = 0;
  for (let y = 0; y < h; y++) hEdge += diff(img, w - 1, y, 0, mod(y - dropY, h));
  hEdge /= h;
  // Dikey tekrar: alt satır, alttaki karonun üst satırına (brick'te w/2 kaymış) değer
  let vEdge = 0;
  for (let x = 0; x < w; x++) vEdge += diff(img, x, h - 1, mod(x - shiftX, w), 0);
  vEdge /= w;

  // Yerel taban çizgisi: kenara bitişik iç sütun/satırların kendi aralarındaki farkı.
  // Kesintisiz bir karoda kenar birleşimi, hemen yanındaki iç geçişlerle aynı büyüklükte olur.
  let hBase = 0;
  for (let y = 0; y < h; y++) hBase += (diff(img, 0, y, 1, y) + diff(img, w - 2, y, w - 1, y)) / 2;
  hBase /= h;
  let vBase = 0;
  for (let x = 0; x < w; x++) vBase += (diff(img, x, 0, x, 1) + diff(img, x, h - 2, x, h - 1)) / 2;
  vBase /= w;

  // Köşe: sağ-alt köşe pikselinin çapraz komşu karodaki karşılığıyla farkı (küçük blok ortalaması)
  const k = Math.max(2, Math.min(16, Math.floor(Math.min(w, h) / 32)));
  let cEdge = 0;
  let cn = 0;
  for (let i = 0; i < k; i++) {
    cEdge += diff(img, w - 1, mod(h - 1 - i, h), 0, mod(h - 1 - i - dropY, h)); // sağ kenar, alt köşe yakını
    cEdge += diff(img, mod(w - 1 - i, w), h - 1, mod(w - 1 - i - shiftX, w), 0); // alt kenar, sağ köşe yakını
    cn += 2;
  }
  cEdge /= cn;

  const horizontal = measure(hEdge, hBase);
  const vertical = measure(vEdge, vBase);
  const corner = measure(cEdge, (hBase + vBase) / 2);
  return { horizontal, vertical, corner, passed: horizontal.passed && vertical.passed && corner.passed };
}
