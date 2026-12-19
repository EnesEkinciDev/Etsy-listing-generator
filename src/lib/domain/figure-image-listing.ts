/**
 * Görselden figür ilanı: ürün kartı açmadan, yüklenen ürün görselleri (AI inceler)
 * ve isteğe bağlı kısa bilgilerle kural seti komutu (KISA İLAN / YENİ İLAN / ÇÖZÜMLE / ALT TEXT /
 * GALERİ) hazırlanır. Saf mantık; hiçbir şey kaydedilmez veya yayımlanmaz.
 * Bilinmeyen alanlar null kalır (asla tahmin veya 0 değil).
 */
import type { TextImage } from "@/lib/ai/providers";
import { matchSection, materialForHeightCm, type FigurePlaybookProfile, type PlaybookMaterial } from "./figure-playbook";

/** Görsel kabul eden komutlar; ilk ikisi tam ilan üretir. */
export const IMAGE_LISTING_COMMAND_IDS = ["short", "listing", "extract", "alt", "gallery"] as const;
export type ImageListingCommandId = (typeof IMAGE_LISTING_COMMAND_IDS)[number];

export const IMAGE_LISTING_MAX_IMAGES = 6;
export const IMAGE_LISTING_TYPES = ["image/jpeg", "image/png", "image/webp"] as const satisfies readonly TextImage["mediaType"][];
/** Tek görselin en büyük boyutu (tarayıcı küçültür; bu sınır sunucu güvencesi). */
export const IMAGE_LISTING_MAX_BYTES = 3 * 1024 * 1024;

export interface ImageListingFields {
  model: string | null;
  character: string | null;
  franchise: string | null;
  designer: string | null;
  section: string | null;
  finishes: ("Unpainted" | "Painted")[];
  /** Serbest metin: "6 in, 8 in, 30 cm". */
  sizes: string | null;
  notes: string | null;
}

export interface ImageListingImage {
  name: string;
  /** Piksel genişlik/yükseklik (bilinmiyorsa null). */
  width: number | null;
  height: number | null;
}

export interface ParsedSize {
  label: string;
  height_in: number | null;
  height_cm: number | null;
  height_cm_source: "supplied" | "converted_from_inches" | null;
  material: PlaybookMaterial | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Boy listesini çözer: virgül, noktalı virgül veya satır ile ayrılmış; birim in, inch, ",
 * cm veya mm. Birimsiz sayı inç kabul edilmez: boy bilinmiyor (null) sayılır.
 */
export function parseSizeList(text: string | null | undefined, profile?: FigurePlaybookProfile): ParsedSize[] {
  if (!text?.trim()) return [];
  return text
    .split(/[,;\n]+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 12)
    .map((label) => {
      const m = label.replace(",", ".").match(/(\d+(?:\.\d+)?)\s*(cm|mm|in(?:ch(?:es)?)?|″|"|'')/i);
      if (!m) return { label, height_in: null, height_cm: null, height_cm_source: null, material: null };
      const v = Number(m[1]);
      const unit = m[2].toLowerCase();
      if (unit === "cm" || unit === "mm") {
        const cm = round2(unit === "mm" ? v / 10 : v);
        return { label, height_in: round2(cm / 2.54), height_cm: cm, height_cm_source: "supplied" as const, material: materialForHeightCm(cm, profile) };
      }
      const cm = round2(v * 2.54);
      return { label, height_in: v, height_cm: cm, height_cm_source: "converted_from_inches" as const, material: materialForHeightCm(cm, profile) };
    });
}

/** Komut girdileri: ürün kartı yalnız girilen bilgiden; görseller dosya adıyla listelenir. */
export function imageListingInputs(fields: ImageListingFields, images: ImageListingImage[], profile?: FigurePlaybookProfile): Record<string, unknown> {
  const t = (v: string | null | undefined) => v?.trim() || null;
  const section = profile ? matchSection(profile, fields.section) : null;
  const product = {
    model: t(fields.model),
    character: t(fields.character),
    franchise: t(fields.franchise),
    designer: t(fields.designer),
    sculptor: null,
    theme: t(fields.section),
    section_id: section?.id ?? null,
    finishes: fields.finishes,
    editions: [],
    sizes: parseSizeList(fields.sizes, profile),
    part_count: null,
    requires_assembly: null,
    included_parts: [],
    custom_scope: null,
    notes: t(fields.notes),
    source: "images_only",
  };
  return {
    product,
    images: images.map((im, i) => ({ file: im.name || `image-${i + 1}`, order: i + 1, width_px: im.width, height_px: im.height, attached: true })),
    evidence: [],
  };
}

/** "data:image/jpeg;base64,...." → sağlayıcı görseli. Tür veya boyut uygun değilse hata metni. */
export function parseImageDataUrl(url: string): { ok: true; image: TextImage; bytes: number } | { ok: false; error: string } {
  const m = /^data:(image\/[a-z+.-]+);base64,([A-Za-z0-9+/=]+)$/.exec(url.trim());
  if (!m) return { ok: false, error: "Görsel okunamadı." };
  const type = m[1] as TextImage["mediaType"];
  if (!(IMAGE_LISTING_TYPES as readonly string[]).includes(type)) return { ok: false, error: "Yalnız JPEG, PNG veya WebP görsel kabul edilir." };
  const data = m[2];
  const bytes = Math.floor((data.length * 3) / 4) - (data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0);
  if (bytes > IMAGE_LISTING_MAX_BYTES) return { ok: false, error: "Görsel 3 MB sınırını aşıyor." };
  return { ok: true, image: { mediaType: type, data }, bytes };
}

/** AI ile oluşturmada modele eklenen kısa yönerge: çıktı yalnız taslak, görünmeyen bilgi uydurulmaz. */
export const IMAGE_LISTING_AI_NOTE =
  "Görseller bu mesaja eklidir (sıra: images listesi). Görselde görünmeyen veya kartta verilmeyen boy, malzeme, lisans ve tasarımcı bilgisini uydurma; bilinmiyorsa belirt. Çıktı yalnız taslaktır.";
