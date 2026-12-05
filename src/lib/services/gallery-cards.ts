import "server-only";
/**
 * Galeri teknik kartları ve düz desen önizlemesi (spec §21). Kart metinleri
 * yapay zekâ görseli değil, gerçek metin katmanıdır (Pango + paketlenmiş
 * DejaVu fontu). Yalnızca doğrulanmış ölçü/malzeme/iddia kullanılır.
 */
import path from "node:path";
import sharp, { type OverlayOptions } from "sharp";
import { compositeWall, rasterizeMask, type Quad } from "@/lib/domain/mockup";
import type { Material, ProductSize, ProductType, RepeatType } from "@/lib/domain/types";

const W = 3200;
const H = 2400;
const FONT = path.join(process.cwd(), "assets/fonts/DejaVuSans.ttf");
const FONT_BOLD = path.join(process.cwd(), "assets/fonts/DejaVuSans-Bold.ttf");
const INK = "#1E1D1B";
const MUTED = "#6B6359";
const BG = { r: 244, g: 239, b: 230 };
const ACCENT = "#2F5D62";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function text(str: string, opts: { size: number; bold?: boolean; color?: string; width?: number }) {
  return sharp({
    text: {
      text: `<span foreground="${opts.color ?? INK}">${esc(str)}</span>`,
      fontfile: opts.bold ? FONT_BOLD : FONT,
      font: `DejaVu Sans${opts.bold ? " Bold" : ""} ${opts.size}`,
      width: opts.width ?? W - 400,
      rgba: true,
      dpi: 72,
      wrap: "word",
    },
  })
    .png()
    .toBuffer({ resolveWithObject: true });
}

interface Line {
  str: string;
  size: number;
  bold?: boolean;
  color?: string;
  gap?: number;
  indent?: number;
}

async function card(title: string, subtitle: string, lines: Line[], footer: string): Promise<Buffer> {
  const layers: OverlayOptions[] = [];
  let y = 200;
  const add = async (l: Line) => {
    // Boş satır yalnızca boşluk bırakır (Pango boş metni işleyemez)
    if (!l.str.trim()) {
      y += l.size + (l.gap ?? 28);
      return true;
    }
    const t = await text(l.str, { size: l.size, bold: l.bold, color: l.color, width: W - 400 - (l.indent ?? 0) });
    if (y + t.info.height > H - 260) return false;
    layers.push({ input: t.data, left: 200 + (l.indent ?? 0), top: y });
    y += t.info.height + (l.gap ?? 28);
    return true;
  };
  await add({ str: title, size: 120, bold: true, gap: 24 });
  await add({ str: subtitle, size: 56, color: MUTED, gap: 90 });
  // Gövde metni küçük önizlemede de okunsun diye büyütülür
  for (const l of lines) if (!(await add({ ...l, size: Math.round(l.size * 1.25) }))) break;
  const f = await text(footer, { size: 40, color: MUTED });
  layers.push({ input: f.data, left: 200, top: H - 160 });
  const bar = await sharp({ create: { width: W - 400, height: 6, channels: 3, background: ACCENT } }).png().toBuffer();
  layers.push({ input: bar, left: 200, top: H - 210 });
  return sharp({ create: { width: W, height: H, channels: 3, background: BG } })
    .composite(layers)
    .jpeg({ quality: 92, chromaSubsampling: "4:4:4" })
    .withIccProfile("srgb")
    .toBuffer();
}

const fmt = (s: ProductSize) => (s.heightIn ? `${s.widthIn} × ${s.heightIn} in` : `${s.widthIn} in wide`);

export interface CardProduct {
  name: string;
  productType: ProductType;
  processingTimeDays: number | null;
}

export async function sizeGuideCard(p: CardProduct, sizes: ProductSize[]): Promise<Buffer> {
  const verified = sizes.filter((s) => s.verification === "VERIFIED" && s.active);
  if (!verified.length) throw new Error("Doğrulanmış ölçü yok.");
  const mural = p.productType === "WALLPAPER_MURAL";
  const panel = verified.find((s) => s.kind === "PANEL");
  const lines: Line[] = [{ str: "Available sizes", size: 72, bold: true, gap: 20 }, ...verified.map((s) => ({ str: `${s.label}  —  ${fmt(s)}`, size: 60, indent: 40 }))];
  lines[lines.length - 1].gap = 70;
  lines.push({ str: "How to measure", size: 72, bold: true, gap: 20 });
  lines.push({ str: "1. Measure the full width and height of your wall in inches.", size: 56, indent: 40 });
  lines.push({ str: "2. Add 2–4 in to the height for trimming.", size: 56, indent: 40 });
  if (panel && !mural) {
    const ex = [96, 120, 144].map((w) => `${w} in wall ≈ ${Math.ceil(w / panel.widthIn)} panels`).join("   ·   ");
    lines.push({ str: `3. Panels are ${panel.widthIn} in wide: ${ex}.`, size: 56, indent: 40 });
  }
  if (mural) lines.push({ str: "3. Your mural is printed in numbered vertical panels to the size you choose.", size: 56, indent: 40 });
  return card(`${mural ? "Mural" : "Wallpaper"} Size Guide`, p.name, lines, "Questions about your wall? Send us a message before ordering.");
}

export async function materialGuideCard(p: CardProduct, materials: Material[]): Promise<Buffer> {
  const verified = materials.filter((m) => m.verification === "VERIFIED" && m.active);
  if (!verified.length) throw new Error("Doğrulanmış malzeme yok.");
  const lines: Line[] = [];
  for (const m of verified) {
    lines.push({ str: m.name, size: 72, bold: true, gap: 12 });
    if (m.description) lines.push({ str: m.description, size: 52, color: MUTED, indent: 40, gap: 12 });
    const claims = m.claims.filter((c) => c.verified).map((c) => c.claim);
    if (claims.length) lines.push({ str: claims.join("  ·  "), size: 52, indent: 40, gap: 12 });
    lines.push({ str: " ", size: 20, gap: 30 });
  }
  return card("Material Options", p.name, lines, "Choose your material from the drop-down menu when ordering.");
}

export async function sampleGuideCard(p: CardProduct, hasSample: boolean): Promise<Buffer> {
  const lines: Line[] = [
    ...(hasSample ? [{ str: "Order a sample first", size: 72, bold: true, gap: 16 }, { str: "Check the color and texture in your own light before ordering the full size.", size: 56, indent: 40, gap: 50 }] : []),
    { str: "How to order", size: 72, bold: true, gap: 16 },
    { str: "1. Measure your wall (width × height, in inches).", size: 56, indent: 40 },
    { str: "2. Choose your size and material.", size: 56, indent: 40 },
    { str: `3. Your order is made for you${p.processingTimeDays ? ` — production takes about ${p.processingTimeDays} business days` : ""}.`, size: 56, indent: 40, gap: 50 },
    { str: "Installation", size: 72, bold: true, gap: 16 },
    { str: "Follow the instructions for the material you choose. A professional installer is recommended for large walls.", size: 56, indent: 40 },
  ];
  return card(hasSample ? "Samples & Ordering" : "Ordering & Installation", p.name, lines, "Room images in this listing are digital mockups.");
}

/** Düz desen önizlemesi: karo birebir döşenir (3 tekrar genişliğinde) veya mural kırpılmadan sığdırılır. */
export async function flatPreview(artwork: Buffer, p: { productType: ProductType; repeatType: RepeatType | null; repeatWidthIn: number | null; repeatHeightIn: number | null }): Promise<Buffer> {
  const src = sharp(artwork, { limitInputPixels: 2_000_000_000 }).toColourspace("srgb").flatten({ background: "#ffffff" });
  if (p.productType === "WALLPAPER_MURAL") {
    const fitted = await src.resize(W - 200, H - 200, { fit: "inside" }).png().toBuffer();
    return sharp({ create: { width: W, height: H, channels: 3, background: BG } })
      .composite([{ input: fitted, gravity: "centre" }])
      .jpeg({ quality: 92, chromaSubsampling: "4:4:4" })
      .withIccProfile("srgb")
      .toBuffer();
  }
  const meta = await sharp(artwork, { limitInputPixels: 2_000_000_000 }).metadata();
  const rw = p.repeatWidthIn ?? 1;
  const rh = p.repeatHeightIn ?? ((meta.height ?? 1) / (meta.width ?? 1)) * rw;
  const tileW = Math.round(W / 3);
  const { data, info } = await src.resize({ width: tileW }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const quad: Quad = [
    [0, 0],
    [W, 0],
    [W, H],
    [0, H],
  ];
  const wallW = rw * 3;
  const res = compositeWall({
    width: W,
    height: H,
    room: new Uint8Array(W * H * 3),
    roomChannels: 3,
    mask: rasterizeMask(W, H, quad, [], 1),
    light: null,
    quad,
    wall: { widthIn: wallW, heightIn: (wallW * H) / W },
    pattern: { data, width: info.width, height: info.height, channels: info.channels },
    mapping: { kind: "TILE", repeatWidthIn: rw, repeatHeightIn: rh, repeatType: p.repeatType === "NONE" ? "STRAIGHT" : p.repeatType, scale: 1, offsetXIn: 0, offsetYIn: 0 },
    outChannels: 3,
  });
  return sharp(res.data, { raw: { width: W, height: H, channels: 3 } }).jpeg({ quality: 92, chromaSubsampling: "4:4:4" }).withIccProfile("srgb").toBuffer();
}
