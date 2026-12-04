import "server-only";
/**
 * Baskı kalite kontrolü (spec §14). Orijinal dosyaya dokunmaz; yalnızca okur.
 *
 * Otomatik yapılanlar: piksel boyutu, oran, fiziksel ölçüde etkin DPI, renk
 * uzayı / ICC profili, saydamlık, seamless birleşim (yatay, dikey, köşe).
 * Otomatik YAPILAMAYANLAR (görsel kontrol şart): istenmeyen yazı/filigran,
 * bozuk motif, sıkıştırma ve AI artefaktları, bulanık detay.
 */
import sharp, { type OverlayOptions } from "sharp";
import { checkResolution } from "@/lib/domain/print-resolution";
import type { QcResult, QcSeverity } from "@/lib/domain/research";
import { analyzeSeams } from "@/lib/domain/seam";
import type { RepeatType } from "@/lib/domain/types";

export type QcDraft = Omit<QcResult, "id" | "productId" | "artworkAssetId" | "checkedAt">;

export interface PrintQcInput {
  data: Buffer;
  /** Seamless/stripe vb. için true; mural için false. */
  seamless: boolean;
  repeatType: RepeatType | null;
  /** Fiziksel hedef ölçü (inç) ve kaynağı. */
  target: { widthIn: number; heightIn: number; source: string; verified: boolean } | null;
  minimumDpi: { value: number; source: string; verified: boolean };
  colorProfileRequirement: string | null;
}

const r = (passed: boolean | null, severity: QcSeverity, checkName: string, details: Record<string, unknown>, score: number | null = null): QcDraft => ({
  checkType: "PRINT",
  checkName,
  passed,
  severity,
  score,
  details,
});

/** Analiz için uzun kenarı en fazla bu kadar piksele küçültülür (kenar ilişkisi korunur). */
const ANALYSIS_MAX = 1600;

export async function runPrintQc(input: PrintQcInput): Promise<QcDraft[]> {
  const img = sharp(input.data, { limitInputPixels: 2_000_000_000 });
  const meta = await img.metadata();
  const w = meta.width ?? 0;
  const h = meta.height ?? 0;
  if (!w || !h) throw new Error("Görsel boyutu okunamadı.");
  const out: QcDraft[] = [];

  out.push(r(true, "INFO", "PIXEL_DIMENSIONS", { widthPx: w, heightPx: h, format: meta.format, bytes: input.data.length }));

  if (input.target) {
    const res = checkResolution(w, h, input.target.widthIn, input.target.heightIn, input.minimumDpi.value);
    out.push(
      r(res.aspectOk, res.aspectOk ? "INFO" : "SEVERE", "ASPECT_RATIO", {
        imageRatio: Math.round((w / h) * 1000) / 1000,
        targetRatio: Math.round((input.target.widthIn / input.target.heightIn) * 1000) / 1000,
        target: `${input.target.widthIn} × ${input.target.heightIn} in`,
        targetSource: input.target.source,
        targetVerified: input.target.verified,
        note: res.aspectOk ? null : "Oran uyuşmuyor; esnetme yasak. Kırpma veya yeniden üretim gerekli.",
      }),
    );
    out.push(
      r(res.meetsMinimum, res.meetsMinimum ? "INFO" : "SEVERE", "EFFECTIVE_DPI", {
        effectiveDpi: res.effectiveDpi,
        minimumDpi: input.minimumDpi.value,
        minimumDpiSource: input.minimumDpi.source,
        minimumDpiVerified: input.minimumDpi.verified,
        requiredPx: `${res.requiredAtMinimum.widthPx} × ${res.requiredAtMinimum.heightPx}`,
        note: res.meetsMinimum ? null : "Çözünürlük yetersiz. Upscaling kayıp detayları garantiyle geri getirmez; görsel kontrol şart.",
      }),
    );
  } else {
    out.push(r(null, "WARN", "PHYSICAL_SIZE", { note: "Fiziksel hedef ölçü yok; etkin DPI ve oran kontrol edilemedi." }));
  }

  const space = meta.space ?? "unknown";
  const hasIcc = Boolean(meta.icc);
  const requirement = input.colorProfileRequirement;
  out.push(
    r(hasIcc ? true : null, hasIcc ? "INFO" : "WARN", "COLOR_PROFILE", {
      colorSpace: space,
      iccEmbedded: hasIcc,
      requirement: requirement ?? "Printseekers renk profili gereksinimi doğrulanmadı",
      note: hasIcc ? null : "Gömülü ICC profili yok; baskı renkleri farklı yorumlanabilir. Printseekers gereksinimini doğrulayın.",
    }),
  );
  if (meta.hasAlpha)
    out.push(r(null, "WARN", "TRANSPARENCY", { note: "Görselde saydamlık kanalı var; baskıda beyaz/boş alan olarak çıkabilir." }));

  if (input.seamless) {
    const scale = Math.min(1, ANALYSIS_MAX / Math.max(w, h));
    const { data, info } = await sharp(input.data, { limitInputPixels: 2_000_000_000 })
      .flatten({ background: "#ffffff" })
      .removeAlpha()
      .resize(Math.max(4, Math.round(w * scale)), Math.max(4, Math.round(h * scale)), { kernel: "lanczos3" })
      .raw()
      .toBuffer({ resolveWithObject: true });
    const seams = analyzeSeams({ data, width: info.width, height: info.height, channels: info.channels }, input.repeatType);
    for (const [name, m] of [
      ["SEAM_HORIZONTAL", seams.horizontal],
      ["SEAM_VERTICAL", seams.vertical],
      ["SEAM_CORNER", seams.corner],
    ] as const)
      out.push(
        r(m.passed, m.passed ? "INFO" : "SEVERE", name, { edgeDiff: m.edgeDiff, baselineDiff: m.baselineDiff, ratio: m.ratio, repeatType: input.repeatType ?? "STRAIGHT", analyzedAt: `${info.width}×${info.height}` }, m.score),
      );
  }

  out.push(
    r(null, "WARN", "VISUAL_REVIEW_REQUIRED", {
      note: "İstenmeyen yazı/filigran, bozuk motif, sıkıştırma/AI artefaktları ve bulanık detaylar otomatik tespit edilmez. 2×2 ve 3×3 önizlemeyle görsel kontrol yapın.",
    }),
  );
  return out;
}

/**
 * n×n tekrar önizlemesi (half-drop / brick kaydırmalı). Önizleme türev bir
 * görüntüdür; saklanmaz, orijinal dosya değişmez.
 */
export async function renderRepeatPreview(data: Buffer, n: number, repeatType: RepeatType | null, tileWidth = 360): Promise<Buffer> {
  const base = sharp(data, { limitInputPixels: 2_000_000_000 }).flatten({ background: "#ffffff" }).removeAlpha();
  const meta = await base.metadata();
  const w = tileWidth;
  const h = Math.max(1, Math.round(((meta.height ?? 1) / (meta.width ?? 1)) * w));
  const tile = await base.resize(w, h).png().toBuffer();

  // n+1 karoluk şerit üretip kaydırma miktarı kadar kesmek, negatif konum gerektirmez
  const stack = async (dir: "v" | "h") =>
    sharp({ create: { width: dir === "h" ? w * (n + 1) : w, height: dir === "v" ? h * (n + 1) : h, channels: 3, background: "#ffffff" } })
      .composite(Array.from({ length: n + 1 }, (_, i) => ({ input: tile, left: dir === "h" ? i * w : 0, top: dir === "v" ? i * h : 0 })))
      .png()
      .toBuffer();

  const parts: OverlayOptions[] = [];
  if (repeatType === "BRICK") {
    const strip = await stack("h");
    for (let row = 0; row < n; row++) {
      const offset = row % 2 ? Math.round(w / 2) : 0;
      const piece = await sharp(strip).extract({ left: offset, top: 0, width: w * n, height: h }).toBuffer();
      parts.push({ input: piece, left: 0, top: row * h });
    }
  } else {
    const strip = await stack("v");
    for (let col = 0; col < n; col++) {
      const offset = repeatType === "HALF_DROP" && col % 2 ? Math.round(h / 2) : 0;
      const piece = await sharp(strip).extract({ left: 0, top: offset, width: w, height: h * n }).toBuffer();
      parts.push({ input: piece, left: col * w, top: 0 });
    }
  }
  return sharp({ create: { width: w * n, height: h * n, channels: 3, background: "#ffffff" } })
    .composite(parts)
    .jpeg({ quality: 85 })
    .toBuffer();
}
