/**
 * Kural tabanlı tasarım promptu motoru (spec §13). Yapay zekâ çağırmaz;
 * Product Brief'ten deterministik, ayrıntılı İngilizce prompt üretir.
 *
 * - Seamless: düz 2D, oda/mobilya/perspektif/mockup/yazı/çerçeve/filigran yok,
 *   yatay + dikey kesintisiz tekrar, ürüne özel tekrar ölçüsü ve tipi.
 * - Mural: tam duvar, sürekli sahne, tekrar yok, esnetme yok, güvenli alan.
 * - Seamless ve mural karıştırılmaz.
 */
import type { ProductBrief } from "./research";
import { REPEAT_TYPE_LABELS, type ProductType } from "./types";

export interface BriefIssue {
  field: keyof ProductBrief | "form";
  severity: "error" | "warning";
  message: string;
}

const HEX = /^#[0-9a-f]{6}$/i;
const MURAL_TYPES: ProductType[] = ["WALLPAPER_MURAL"];
export const isMuralType = (t: ProductType) => MURAL_TYPES.includes(t);

/** Rakip kopyalama riski taşıyan ifadeler (spec §37.3). */
const COPY_PATTERNS = [/\bin the style of\b/i, /\bcopy\b/i, /\breplica\b/i, /\bexact(ly)? like\b/i, /\bsame as\b/i, /\bdupe\b/i, /\bknock-?off\b/i];

export function findCopyRisks(text: string, competitorNames: string[] = []): string[] {
  const hits: string[] = [];
  for (const p of COPY_PATTERNS) {
    const m = text.match(p);
    if (m) hits.push(m[0]);
  }
  for (const name of competitorNames) {
    if (name.trim().length >= 3 && text.toLowerCase().includes(name.trim().toLowerCase())) hits.push(name);
  }
  return [...new Set(hits)];
}

export function validateBrief(b: ProductBrief, competitorNames: string[] = []): BriefIssue[] {
  const issues: BriefIssue[] = [];
  const mural = isMuralType(b.productType);
  if (!b.designName.trim()) issues.push({ field: "designName", severity: "error", message: "Tasarım adı gerekli." });
  if (b.motifs.length === 0) issues.push({ field: "motifs", severity: "error", message: "En az bir motif tanımlayın; genel prompt üretilmez." });
  if (b.palette.length === 0) issues.push({ field: "palette", severity: "error", message: "Renk paleti (HEX kodlarıyla) gerekli." });
  for (const c of b.palette)
    if (!HEX.test(c.hex)) issues.push({ field: "palette", severity: "error", message: `Geçersiz renk kodu: ${c.hex} (#RRGGBB olmalı).` });
  if (mural) {
    if (b.repeatType && b.repeatType !== "NONE")
      issues.push({ field: "repeatType", severity: "error", message: "Mural ürüne tekrar tipi verilemez; mural seamless desene dönüştürülmez." });
    if (!b.muralWidthIn || !b.muralHeightIn)
      issues.push({ field: "muralWidthIn", severity: "warning", message: "Mural duvar ölçüsü girilmedi; güvenli alan ve oran kontrolü yapılamaz." });
  } else {
    if (b.repeatType === "NONE") issues.push({ field: "repeatType", severity: "error", message: "Seamless ürün tekrarsız olamaz." });
    if (!b.repeatType) issues.push({ field: "repeatType", severity: "warning", message: "Tekrar tipi seçilmedi; straight repeat varsayılır." });
    if (!b.repeatWidthIn || !b.repeatHeightIn)
      issues.push({
        field: "repeatWidthIn",
        severity: "warning",
        message: "Ürüne özel tekrar ölçüsü yok; marka çalışma hedefi (28 × 42 in) kullanılır — Printseekers doğrulaması bekliyor.",
      });
  }
  if (b.upperSectionPct !== null && (b.upperSectionPct <= 0 || b.upperSectionPct >= 100))
    issues.push({ field: "upperSectionPct", severity: "error", message: "Üst bölüm oranı 0–100 arasında olmalı." });
  if (!b.physicalScale) issues.push({ field: "physicalScale", severity: "warning", message: "Motif ölçeği (inç) belirtilmedi." });
  const free = [b.designName, b.composition, b.designStyle, b.commercialObjective, ...b.motifs, ...b.differentiationPoints].filter(Boolean).join(" \n ");
  const risks = findCopyRisks(free, competitorNames);
  if (risks.length)
    issues.push({ field: "form", severity: "error", message: `Rakip kopyalama riski: "${risks.join('", "')}". Rakip tasarımına/mağazasına atıf yapmayın; özgün tarif edin.` });
  return issues;
}

const DENSITY_TEXT = {
  SPARSE: "sparse, airy layout with generous negative space between motifs",
  MEDIUM: "balanced medium density with an even scatter and comfortable breathing room",
  DENSE: "dense, rich all-over coverage where motifs overlap gently with no empty patches",
} as const;

export interface GeneratedPrompt {
  prompt: string;
  negativePrompt: string;
  /** Kullanılan ölçülerin kaynağı (ürüne özel / çalışma hedefi). */
  assumptions: string[];
}

export const WORKING_TARGET = { widthIn: 28, heightIn: 42 } as const;

function paletteText(b: ProductBrief) {
  return b.palette.map((c) => (c.name ? `${c.name} ${c.hex.toUpperCase()}` : c.hex.toUpperCase())).join(", ");
}

function list(xs: string[]) {
  if (xs.length <= 1) return xs.join("");
  return `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;
}

const BASE_NEGATIVE = [
  "text",
  "letters",
  "typography",
  "watermark",
  "signature",
  "logo",
  "frame",
  "border",
  "room",
  "interior",
  "furniture",
  "product mockup",
  "photograph",
  "3d render",
  "perspective",
  "vignette",
  "drop shadows",
  "uneven lighting",
  "blurry details",
  "jpeg artifacts",
  "noise",
  "low resolution",
  "distorted motifs",
  "deformed shapes",
];

export function generateDesignPrompt(b: ProductBrief): GeneratedPrompt {
  const assumptions: string[] = [];
  const mural = isMuralType(b.productType);
  const motifs = list(b.motifs);
  const style = b.designStyle ? `${b.designStyle} ` : "";
  const technique = b.drawingTechnique ?? "clean hand-drawn illustration with crisp, print-ready linework and flat color fills";
  const background = b.background ?? "a solid, evenly colored background";
  const lines: string[] = [];
  const negative = [...BASE_NEGATIVE];

  if (mural) {
    const w = b.muralWidthIn;
    const h = b.muralHeightIn;
    if (!w || !h) assumptions.push("Mural duvar ölçüsü yok; oran prompt'a eklenmedi.");
    lines.push(
      `Full-wall ${style}wallpaper mural artwork titled "${b.designName}": one continuous scenic composition, flat 2D print artwork, viewed straight-on.`,
      `Scene and motifs: ${motifs}, rendered as ${technique}.`,
      b.composition ? `Composition: ${b.composition}.` : "Composition: a single uninterrupted scene that flows across the entire width with a clear focal area and a calm, readable horizon.",
      `Color palette (use only these colors): ${paletteText(b)}. Background: ${background}.`,
      w && h
        ? `Format: designed for a ${w} × ${h} in wall (aspect ratio ${(w / h).toFixed(3)}:1). Do not stretch or squash the artwork to fit; the composition is planned for this exact proportion.`
        : "Format: keep the composition adaptable to different wall proportions by extending background areas, never by stretching motifs.",
      "Keep all key focal motifs inside a central safe area at least 6 in away from every outer edge so trimming and panel cut lines never cut through faces, flowers or other focal details.",
      b.physicalScale ? `Physical scale: ${b.physicalScale}.` : "",
      "This is a single non-repeating image: no tiling, no repeated tile structure, no artificial vanishing-point perspective.",
      "Print constraints: high detail suitable for large-format wallpaper printing, even flat lighting, no shading baked in from a light source, smooth color transitions without banding.",
      "No room, no furniture, no wall, no product mockup, no text, no frame, no watermark.",
    );
    negative.push("repeating pattern", "tiled", "seamless pattern", "stretched", "squashed", "warped aspect ratio", "fisheye", "cropped focal subject");
  } else {
    let w = b.repeatWidthIn;
    let h = b.repeatHeightIn;
    if (!w || !h) {
      w = WORKING_TARGET.widthIn;
      h = WORKING_TARGET.heightIn;
      assumptions.push("Tekrar ölçüsü olarak marka çalışma hedefi 28 × 42 in kullanıldı (Printseekers doğrulaması bekliyor).");
    }
    const repeat = b.repeatType && b.repeatType !== "NONE" ? b.repeatType : "STRAIGHT";
    if (!b.repeatType) assumptions.push("Tekrar tipi seçilmediği için straight repeat varsayıldı.");
    const repeatText = {
      STRAIGHT: "straight (block) repeat: the tile repeats directly side by side and directly above and below",
      HALF_DROP: "half-drop repeat: each neighboring column is shifted down by exactly half the tile height, so motifs crossing the right edge continue on the left edge half a tile lower",
      BRICK: "brick repeat: each neighboring row is shifted sideways by exactly half the tile width",
      ENGINEERED: "engineered repeat with a carefully planned motif flow so no obvious grid, diagonal stripe or visual hole appears when tiled",
    }[repeat];
    lines.push(
      `Seamless repeating ${style}wallpaper pattern titled "${b.designName}", flat 2D print artwork tile, viewed perfectly straight-on and filling the canvas edge to edge.`,
      `Motifs: ${motifs}, drawn as ${technique}.`,
      b.composition ? `Composition: ${b.composition}.` : "Composition: motifs distributed in a natural flowing rhythm with varied orientation and size so the repeat is not obvious.",
      b.patternDensity ? `Pattern density: ${DENSITY_TEXT[b.patternDensity]}.` : "",
      `Color palette (use only these colors): ${paletteText(b)}. Background: ${background}.`,
      `Repeat structure: ${repeatText}. The tile must be seamless both horizontally and vertically: any motif crossing the left edge continues exactly on the right edge and any motif crossing the top edge continues exactly on the bottom edge, with matching color and line weight at every join and corner.`,
      `Physical repeat size: ${w} × ${h} in (aspect ratio ${(w / h).toFixed(3)}:1, portrait).${b.physicalScale ? ` Motif scale: ${b.physicalScale}.` : ""}`,
      b.productType === "STRIPE"
        ? "Stripes must be perfectly straight and parallel with exactly uniform widths; no wobble, no warping, no perspective distortion."
        : "",
      (b.productType === "HALF_WALL" || b.productType === "TWO_SECTION" || b.productType === "BORDER_INTEGRATED") && b.upperSectionPct
        ? `Layout: upper section ${b.upperSectionPct}% of the height, lower patterned section ${100 - b.upperSectionPct}%${b.dividerDescription ? `, separated by ${b.dividerDescription}` : ""}. The split stays perfectly horizontal.`
        : "",
      "Print constraints: crisp clean edges, consistent line weight, flat even lighting with no cast shadows, no gradients that could band in print, high detail suitable for large-format wallpaper printing.",
      "No room, no furniture, no perspective, no product mockup, no text, no frame, no watermark.",
    );
    negative.push("visible seams", "tile edges", "mismatched edges", "motifs cut off at the edges", "obvious grid", "stretched");
  }
  if (b.differentiationPoints.length) lines.push(`Distinctive details: ${list(b.differentiationPoints)}.`);
  if (b.productionRequirements) lines.push(`Production notes: ${b.productionRequirements}.`);

  const extra = (b.negativePrompt ?? "")
    .split(/[,\n]/)
    .map((x) => x.trim())
    .filter(Boolean);
  return {
    prompt: lines.filter(Boolean).join("\n"),
    negativePrompt: [...new Set([...negative, ...extra])].join(", "),
    assumptions,
  };
}

export const repeatLabel = (t: ProductBrief["repeatType"]) => (t ? REPEAT_TYPE_LABELS[t] : "—");

/** Ürün kaydından başlangıç brief'i (boş alanlar null; uydurma değer yok). */
export function briefFromProduct(
  p: { name: string; sku: string; productType: ProductType; designVersion: number; primaryKeyword: string | null; targetRoom: string | null; designStyle: string | null; repeatType: ProductBrief["repeatType"]; repeatWidthIn: number | null; repeatHeightIn: number | null },
  extra: Partial<ProductBrief> = {},
): ProductBrief {
  const mural = isMuralType(p.productType);
  return {
    designName: p.name,
    sku: p.sku,
    productType: p.productType,
    collection: null,
    designVersion: p.designVersion,
    primaryKeyword: p.primaryKeyword,
    commercialObjective: null,
    targetRoom: p.targetRoom,
    designStyle: p.designStyle,
    motifs: [],
    palette: [],
    composition: null,
    patternDensity: null,
    physicalScale: null,
    drawingTechnique: null,
    background: null,
    repeatType: mural ? "NONE" : p.repeatType,
    repeatWidthIn: mural ? null : p.repeatWidthIn,
    repeatHeightIn: mural ? null : p.repeatHeightIn,
    muralWidthIn: null,
    muralHeightIn: null,
    upperSectionPct: null,
    dividerDescription: null,
    productionRequirements: null,
    differentiationPoints: [],
    negativePrompt: null,
    sourceOpportunityId: null,
    ...extra,
  };
}
