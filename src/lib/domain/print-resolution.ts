/**
 * Fiziksel baskı çözünürlüğü hesapları (spec §14).
 * Değerler matematikseldir; gerçek üretim gereksinimleri üretim partneri
 * (Printseekers) tarafından doğrulanmalıdır.
 */

export function requiredPixels(widthIn: number, heightIn: number, dpi: number) {
  if (!(widthIn > 0 && heightIn > 0 && dpi > 0)) throw new Error("Ölçüler ve DPI pozitif olmalı.");
  return { widthPx: Math.ceil(widthIn * dpi), heightPx: Math.ceil(heightIn * dpi) };
}

/** Bir görselin belirli fiziksel boyuta basıldığında etkin DPI'ı (iki eksenin küçüğü). */
export function effectiveDpi(widthPx: number, heightPx: number, widthIn: number, heightIn: number) {
  if (!(widthPx > 0 && heightPx > 0 && widthIn > 0 && heightIn > 0)) throw new Error("Geçersiz boyut.");
  const x = widthPx / widthIn;
  const y = heightPx / heightIn;
  return { dpiX: x, dpiY: y, effective: Math.min(x, y), anisotropic: Math.abs(x - y) / Math.max(x, y) > 0.01 };
}

export function aspectRatio(w: number, h: number) {
  return w / h;
}

/** Kaynak görsel oranı hedef tekrar oranına tolerans içinde uyuyor mu? */
export function aspectMatches(widthPx: number, heightPx: number, targetW: number, targetH: number, tolerance = 0.005) {
  const a = widthPx / heightPx;
  const b = targetW / targetH;
  return Math.abs(a - b) / b <= tolerance;
}

export interface ResolutionCheck {
  effectiveDpi: number;
  meetsMinimum: boolean;
  aspectOk: boolean;
  requiredAtMinimum: { widthPx: number; heightPx: number };
  notes: string[];
}

export function checkResolution(
  widthPx: number,
  heightPx: number,
  physicalWidthIn: number,
  physicalHeightIn: number,
  minimumDpi: number,
): ResolutionCheck {
  const eff = effectiveDpi(widthPx, heightPx, physicalWidthIn, physicalHeightIn);
  const notes: string[] = [];
  const aspectOk = !eff.anisotropic;
  if (!aspectOk) notes.push("Görsel oranı fiziksel ölçüyle uyuşmuyor; esnetme gerekir — yasak. Kırpma veya yeniden üretim gerekli.");
  const meetsMinimum = eff.effective >= minimumDpi;
  if (!meetsMinimum)
    notes.push("Çözünürlük yetersiz. Upscaling kayıp detayları garantiyle geri getirmez; görsel kontrol şarttır.");
  return {
    effectiveDpi: Math.round(eff.effective * 10) / 10,
    meetsMinimum,
    aspectOk,
    requiredAtMinimum: requiredPixels(physicalWidthIn, physicalHeightIn, minimumDpi),
    notes,
  };
}
