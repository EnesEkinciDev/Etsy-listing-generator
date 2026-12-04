import "server-only";
/**
 * Aşama 2 — deterministik artwork compositing (spec §15) ve mockup kalite
 * kontrolü (spec §17). Kaynak desen yalnızca okunur ve örneklenir; çıktı
 * dosyası, kaynak dosyanın SHA-256'sı ile birlikte kaydedilir.
 */
import sharp from "sharp";
import {
  compositeWall,
  computeCrop,
  downscaleMask,
  lightFactors,
  lumaStdDev,
  maskCoverage,
  measureFidelity,
  muralPixelsPerInch,
  perspectiveReport,
  quadCentroid,
  rasterizeMask,
  rectifyWall,
  requiredTileWidth,
  toOutput,
  wallPixelsPerInch,
  type PatternMapping,
  type PixelImage,
  type Pt,
  type Quad,
  type WallSize,
} from "@/lib/domain/mockup";
import type { MockupParams, TemplateSnapshot } from "@/lib/domain/mockup-records";
import { MOCKUP_FORMATS } from "@/lib/domain/mockup-scenes";
import type { QcResult, QcSeverity } from "@/lib/domain/research";

export const RENDERER_VERSION = "vf-mockup-1";
const LIMIT = { limitInputPixels: 2_000_000_000 } as const;

export type MockupQcDraft = Omit<QcResult, "id" | "productId" | "artworkAssetId" | "mockupAssetId" | "checkedAt">;

const qc = (checkName: string, passed: boolean | null, severity: QcSeverity, details: Record<string, unknown>, score: number | null = null): MockupQcDraft => ({
  checkType: "MOCKUP",
  checkName,
  passed,
  severity,
  score,
  details,
});

/** Mockup kaynak sadakati eşikleri (ışık katmanı çıkarıldıktan sonra, 0–255). */
export const FIDELITY_THRESHOLDS = { pass: 8, severe: 16 } as const;

export interface RenderRequest {
  room: Buffer;
  pattern: Buffer;
  template: TemplateSnapshot;
  mapping: PatternMapping;
  params: MockupParams;
  aiRoom: boolean;
  /** Fiziksel ölçek neden yaklaşık (boşsa fiziksel). */
  scaleNotes: string[];
}

export interface RenderResult {
  jpeg: Buffer;
  width: number;
  height: number;
  checks: MockupQcDraft[];
  approximateScale: boolean;
  severe: number;
  warn: number;
  fidelityMeanDiff: number | null;
  wallCoveragePct: number;
}

/** Mockup'taki duvarı düz dikdörtgene açar (kaynak karşılaştırması için). */
export async function rectifyMockup(jpeg: Buffer, quad: Quad, wall: WallSize, maxW = 900): Promise<Buffer> {
  const { data, info } = await sharp(jpeg).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = maxW;
  const h = Math.max(1, Math.round((w * wall.heightIn) / wall.widthIn));
  const flat = rectifyWall({ data, width: info.width, height: info.height, channels: info.channels }, quad, w, h);
  return sharp(flat, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 88 }).toBuffer();
}

/** Mockup çıktısındaki (format koordinatında) duvar dörtgeni. */
export function outputGeometry(t: TemplateSnapshot, roomW: number, roomH: number, params: MockupParams) {
  const fmt = MOCKUP_FORMATS[params.format];
  const crop = computeCrop(roomW, roomH, fmt.width / fmt.height, params.crop, quadCentroid(t.wallQuad));
  const map = (p: Pt) => toOutput(p, crop, fmt.width, fmt.height);
  return {
    crop,
    width: fmt.width,
    height: fmt.height,
    quad: t.wallQuad.map(map) as Quad,
    wallPoly: (t.wallPolygon ?? t.wallQuad).map(map),
    occluders: t.occlusionPolygons.map((poly) => poly.map(map)),
  };
}

export async function renderMockup(req: RenderRequest): Promise<RenderResult> {
  const { template: t, params, mapping } = req;
  const wall: WallSize = { widthIn: t.wallWidthIn, heightIn: t.wallHeightIn };

  const roomImg = sharp(req.room, LIMIT).rotate();
  const roomMeta = await roomImg.metadata();
  const roomW = roomMeta.autoOrient?.width ?? roomMeta.width ?? 0;
  const roomH = roomMeta.autoOrient?.height ?? roomMeta.height ?? 0;
  if (!roomW || !roomH) throw new Error("Oda görseli okunamadı.");
  const g = outputGeometry(t, roomW, roomH, params);
  const W = g.width;
  const H = g.height;

  // 1) Oda: kırp + çıktı boyutuna getir (sRGB, RGB)
  const room = await sharp(req.room, LIMIT)
    .rotate()
    .extract({ left: g.crop.x, top: g.crop.y, width: g.crop.w, height: g.crop.h })
    .resize(W, H, { fit: "fill", kernel: "lanczos3" })
    .toColourspace("srgb")
    .removeAlpha()
    .raw()
    .toBuffer();

  // 2) Maske: duvar poligonu − mobilya poligonları
  const mask = rasterizeMask(W, H, g.wallPoly, g.occluders, 2);

  // 3) Işık katmanı: boş duvarın bulanıklaştırılmış parlaklığı (ayrı katman)
  const luma = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) luma[i] = Math.round(0.299 * room[i * 3] + 0.587 * room[i * 3 + 1] + 0.114 * room[i * 3 + 2]);
  const blurred = await sharp(luma, { raw: { width: W, height: H, channels: 1 } })
    .blur(Math.max(0.5, W / 160))
    .raw()
    .toBuffer();
  const light = lightFactors(blurred, 1, mask, params.lightingIntensity);

  // 4) Desen: yalnızca okunur. Gereğinden çok büyükse görüntüleme kopyası küçültülür.
  let pat = sharp(req.pattern, LIMIT).toColourspace("srgb").flatten({ background: "#ffffff" });
  const pMeta = await sharp(req.pattern, LIMIT).metadata();
  const srcW = pMeta.width ?? 0;
  const srcH = pMeta.height ?? 0;
  if (!srcW || !srcH) throw new Error("Kaynak desen okunamadı.");
  let targetW = srcW;
  const wallPpi = wallPixelsPerInch(g.quad, wall);
  let patternUpscale = 1;
  if (mapping.kind === "TILE") {
    const need = requiredTileWidth(g.quad, wall, mapping);
    if (srcW > need) targetW = need;
    patternUpscale = (wallPpi * mapping.repeatWidthIn * mapping.scale) / srcW;
  } else {
    const { ppi } = muralPixelsPerInch(mapping, srcW, srcH, wall); // oran uyuşmazsa burada hata
    const need = wallPpi * 1.5;
    if (ppi > need) targetW = Math.max(64, Math.round((srcW * need) / ppi));
    patternUpscale = wallPpi / ppi;
  }
  if (targetW < srcW) pat = pat.resize({ width: targetW, kernel: "lanczos3" });
  const { data: pData, info: pInfo } = await pat.removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const pattern: PixelImage = { data: pData, width: pInfo.width, height: pInfo.height, channels: pInfo.channels };

  // 5) Compositing
  const comp = compositeWall({ width: W, height: H, room, roomChannels: 3, mask, light, quad: g.quad, wall, pattern, mapping, outChannels: 3 });

  // 6) Export: sRGB, yüksek kalite JPEG
  const jpeg = await sharp(comp.data, { raw: { width: W, height: H, channels: 3 } })
    .jpeg({ quality: 92, chromaSubsampling: "4:4:4", mozjpeg: true })
    .withIccProfile("srgb")
    .toBuffer();

  // ───────────── Kalite kontrolü (çıktı dosyası yeniden çözülerek) ─────────────
  const checks: MockupQcDraft[] = [];
  const decoded = await sharp(jpeg).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const outImg: PixelImage = { data: decoded.data, width: decoded.info.width, height: decoded.info.height, channels: decoded.info.channels };

  const fid = measureFidelity(outImg, mask, light, g.quad, wall, pattern, mapping);
  const fidSeverity: QcSeverity = !fid.samples ? "SEVERE" : fid.meanAbsDiff <= FIDELITY_THRESHOLDS.pass ? "INFO" : fid.meanAbsDiff <= FIDELITY_THRESHOLDS.severe ? "WARN" : "SEVERE";
  checks.push(
    qc(
      "SOURCE_FIDELITY",
      fid.samples ? fid.meanAbsDiff <= FIDELITY_THRESHOLDS.severe : false,
      fidSeverity,
      {
        method: "Ters perspektif: duvar ızgarası çıktıya yansıtıldı, ışık katmanı çıkarılıp kaynak desenle kıyaslandı.",
        samples: fid.samples,
        meanAbsDiff: fid.meanAbsDiff,
        p95Diff: fid.p95Diff,
        thresholds: FIDELITY_THRESHOLDS,
        note: !fid.samples
          ? "Görünür, mobilyasız duvar alanı yok; sadakat ölçülemedi."
          : "Benzerlik metriği tek başına onay için yeterli değildir; görsel kontrol şart.",
      },
      fid.samples ? Math.max(0, Math.round(100 - fid.meanAbsDiff * 4)) : null,
    ),
  );
  const maxShift = fid.samples ? Math.max(...fid.meanShift.map(Math.abs)) : NaN;
  checks.push(
    qc("COLOR_CONSISTENCY", fid.samples ? maxShift <= 10 : null, !fid.samples ? "WARN" : maxShift <= 6 ? "INFO" : maxShift <= 10 ? "WARN" : "SEVERE", {
      meanShiftRGB: fid.meanShift,
      note: "Işık katmanı dışında renk kayması olmamalı (yeniden renklendirme yasak).",
    }),
  );

  const approximate = comp.approximateScale || req.scaleNotes.length > 0 || t.wallDimsApproximate;
  const scaleReasons = [...req.scaleNotes];
  if (t.wallDimsApproximate) scaleReasons.push("Duvar ölçüsü tahmini.");
  if (mapping.scale !== 1) scaleReasons.push(`Desen ölçeği fiziksel değerden farklı (×${mapping.scale}).`);
  if (mapping.kind === "MURAL" && !(mapping.muralWidthIn && mapping.muralHeightIn)) scaleReasons.push("Mural fiziksel ölçüsü seçilmedi; duvarı kaplayan kırpma kullanıldı.");
  checks.push(
    qc(mapping.kind === "TILE" ? "PATTERN_REPEAT_SCALE" : "MURAL_CROP_SCALE", approximate ? null : true, approximate ? "WARN" : "INFO", {
      approximateScale: approximate,
      reasons: scaleReasons,
      wall: `${wall.widthIn} × ${wall.heightIn} in`,
      mapping:
        mapping.kind === "TILE"
          ? { repeat: `${mapping.repeatWidthIn} × ${mapping.repeatHeightIn} in`, repeatType: mapping.repeatType, scale: mapping.scale, offsetIn: [mapping.offsetXIn, mapping.offsetYIn] }
          : { mural: mapping.muralWidthIn ? `${mapping.muralWidthIn} × ${mapping.muralHeightIn} in` : null, scale: mapping.scale, offsetIn: [mapping.offsetXIn, mapping.offsetYIn], stretched: false },
      note: approximate ? "Mockup üzerinde ve ilanda ölçek 'yaklaşık' olarak belirtilmeli." : "Fiziksel tekrar ölçüsü korunuyor.",
    }),
  );
  if (mapping.kind === "MURAL") {
    const unc = Math.round(comp.uncoveredWallRatio * 1000) / 10;
    checks.push(
      qc("MURAL_COVERAGE", unc <= 0.5, unc <= 0.5 ? "INFO" : "WARN", {
        uncoveredWallPct: unc,
        note: unc <= 0.5 ? "Mural duvarı kaplıyor; kompozisyon esnetilmedi veya çoğaltılmadı." : "Mural duvarı tamamen kaplamıyor; eksik alan ÜRETİLMEDİ, oda duvarı görünür. Daha büyük ölçü seçin veya duvar ölçüsünü kontrol edin.",
      }),
    );
  }

  const persp = perspectiveReport(g.quad);
  const perspOk = persp.convex && persp.maxVerticalTiltDeg <= 6 && persp.sideRatio <= 1.6;
  checks.push(
    qc("PERSPECTIVE", persp.convex ? perspOk : false, !persp.convex ? "SEVERE" : perspOk ? "INFO" : "WARN", {
      ...persp,
      note: perspOk ? "Kontrollü perspektif." : "Dikey çizgiler eğik veya yan açı fazla; spec düz/kontrollü perspektif ister.",
    }),
  );

  // Kapsama/occlusion/taşma: düşük çözünürlükte hızlı ölçüm
  const sw = 400;
  const sh = Math.round((400 * H) / W);
  const sx = sw / W;
  const scalePoly = (p: Pt[]) => p.map(([x, y]) => [x * sx, y * sx] as Pt);
  const wallOnly = rasterizeMask(sw, sh, scalePoly(g.wallPoly), [], 2);
  const quadOnly = rasterizeMask(sw, sh, scalePoly(g.quad), [], 2);
  const small = downscaleMask(mask, W, H, sw, sh);
  const coverage = maskCoverage(small);
  const wallCov = maskCoverage(wallOnly);
  const occludedPct = wallCov ? Math.round((1 - coverage / wallCov) * 1000) / 10 : 0;
  const coveragePct = Math.round(coverage * 1000) / 10;
  const hero = params.role === "HERO";
  const coverageOk = !hero || (coveragePct >= 55 && coveragePct <= 80);
  checks.push(
    qc("WALL_COVERAGE", coverageOk, coverageOk ? "INFO" : "WARN", {
      wallCoveragePct: coveragePct,
      target: hero ? "Hero: kadrajın ~%60–75'i desenli duvar" : null,
      format: params.format,
    }),
  );
  checks.push(
    qc("FURNITURE_OCCLUSION", occludedPct <= 35, occludedPct <= 35 ? "INFO" : "WARN", {
      occluders: t.occlusionPolygons.length,
      occludedWallPct: occludedPct,
      note: t.occlusionPolygons.length === 0 ? "Mobilya maskesi yok: duvar önündeki objeler desenin altında kalır. Duvar önünde obje varsa maske çizin." : null,
    }),
  );
  let outside = 0;
  let wallSum = 0;
  for (let i = 0; i < wallOnly.length; i++) {
    wallSum += wallOnly[i];
    outside += Math.max(0, wallOnly[i] - quadOnly[i]);
  }
  const leakPct = wallSum ? Math.round((outside / wallSum) * 1000) / 10 : 0;
  checks.push(
    qc("EDGE_LEAKAGE", leakPct <= 3, leakPct <= 3 ? "INFO" : "WARN", {
      maskOutsidePlanePct: leakPct,
      note: leakPct <= 3 ? null : "Duvar maskesi perspektif düzleminin dışına taşıyor; desen düzlem dışına uzatılıyor olabilir.",
    }),
  );

  // Küçük önizleme (Etsy arama ızgarası) okunabilirliği
  const thumbW = 340;
  const thumbH = Math.round((thumbW * H) / W);
  const thumb = await sharp(jpeg).resize(thumbW, thumbH).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const thumbStd = lumaStdDev({ data: thumb.data, width: thumb.info.width, height: thumb.info.height, channels: thumb.info.channels }, downscaleMask(mask, W, H, thumb.info.width, thumb.info.height));
  checks.push(
    qc("THUMBNAIL_VISIBILITY", thumbStd >= 8, thumbStd >= 8 ? "INFO" : "WARN", {
      thumbnail: `${thumbW}×${thumbH}`,
      wallLumaStdDev: thumbStd,
      note: thumbStd >= 8 ? null : "Küçük önizlemede motif seçilemeyebilir; daha yakın kadraj veya farklı sahne deneyin.",
    }),
  );

  const roomUpscale = Math.round((W / g.crop.w) * 100) / 100;
  const resOk = roomUpscale <= 1.25 && patternUpscale <= 1.5;
  checks.push(
    qc("OUTPUT_RESOLUTION", resOk, resOk ? "INFO" : "WARN", {
      output: `${W}×${H}`,
      roomCrop: `${g.crop.w}×${g.crop.h}`,
      roomUpscale,
      patternUpscale: Math.round(patternUpscale * 100) / 100,
      note: [
        roomUpscale > 1.25 ? "Oda görseli çıktı için büyütüldü; daha yüksek çözünürlüklü oda görseli önerilir." : null,
        patternUpscale > 1.5 ? "Desen bu kadrajda büyütülüyor; yakın çekimde yumuşak görünebilir." : null,
      ]
        .filter(Boolean)
        .join(" ") || null,
    }),
  );
  checks.push(qc("COMPRESSION", true, "INFO", { format: "JPEG", quality: 92, chromaSubsampling: "4:4:4", colorProfile: "sRGB (gömülü ICC)", bytes: jpeg.length }));
  checks.push(
    qc("ROOM_SOURCE_DISCLOSURE", true, "INFO", {
      aiRoom: req.aiRoom,
      note: req.aiRoom ? "Oda görseli AI üretimi: gerçek kurulum fotoğrafı olarak tanımlanamaz." : "Oda görseli gerçek/lisanslı fotoğraf olarak işaretli.",
    }),
  );
  checks.push(
    qc("VISUAL_REVIEW_REQUIRED", null, "WARN", {
      checklist: ["Işık ve gölge gerçekçiliği", "Oda gerçekçiliği", "Motif korunumu", "Mobilya maskesi doğruluğu", "Kenar taşması", "Kare kadrajda ana motif"],
      note: "Bu maddeler otomatik onaylanamaz.",
    }),
  );

  const severe = checks.filter((c) => c.passed === false && c.severity === "SEVERE").length;
  const warn = checks.filter((c) => c.severity === "WARN").length;
  return {
    jpeg,
    width: W,
    height: H,
    checks,
    approximateScale: approximate,
    severe,
    warn,
    fidelityMeanDiff: fid.samples ? fid.meanAbsDiff : null,
    wallCoveragePct: coveragePct,
  };
}
