/**
 * Görselden figür ilanı: ürün kartı açmadan, yüklenen ürün görselleri (AI inceler)
 * ve isteğe bağlı kısa bilgilerle kural seti komutu (KISA İLAN / YENİ İLAN / ÇÖZÜMLE / ALT TEXT /
 * GALERİ) hazırlanır. Saf mantık; hiçbir şey kaydedilmez veya yayımlanmaz.
 * Bilinmeyen alanlar null kalır (asla tahmin veya 0 değil).
 */
import type { TextImage } from "@/lib/ai/providers";
import { composeFigureCommandPrompt, matchSection, materialForHeightCm, profileForPrompt, type FigurePlaybookProfile, type PlaybookMaterial } from "./figure-playbook";

/** Görselden ilan için önerilen komutlar (seçicide üstte); kural setinin diğer komutları da seçilebilir. */
export const IMAGE_LISTING_COMMAND_IDS = ["short", "listing", "extract", "alt", "gallery"] as const;
export type ImageListingCommandId = (typeof IMAGE_LISTING_COMMAND_IDS)[number];

/** Varsayılan mod: tek istekte tam ilan (YENİ İLAN + tek seferde teslim yönergesi). */
export const FULL_LISTING_ID = "full";

/** Tek seferde tam ilan: ara soru yok, kopyalanmaya hazır tek yanıt. Her iki mağaza kullanır. */
export const SINGLE_SHOT_NOTE_TR =
  "TEK SEFERDE TAM İLAN: Ara soru sorma, onay bekleme, işi parçalara bölme. Görselleri incele ve tek yanıtta, kopyalanmaya hazır sırayla eksiksiz ver: seçili başlık (ve kısa gerekçe), doğal ABD İngilizcesi açıklama, tek satırda 13 etiket, satılan seçenekler/ölçüler, her görsel için İngilizce alt text ve galeri sırası. Düz metin kullan (JSON istenmedi). Bilinmeyen veya doğrulanmamış bilgiyi müşteri metnine koyma; en sonda Türkçe “Kontrol edilecekler” listesinde topla.";

/** Komut girdilerinde görsel bekleyen anahtarlar: yüklenen görseller bunlara gider. */
export const IMAGE_INPUT_KEYS = [
  "images",
  "physical_photo",
  "reference",
  "photo",
  "model",
  "angle_references",
  "pet_photo",
  "portrait",
  "full_body",
  "seven_photos",
  "physical_footage",
  "logo",
] as const;
/** Ürün kartı veya ayardan gelen anahtarlar; ek metinle doldurulmaz. */
const STRUCTURED_KEYS = new Set<string>(["product", "evidence", "settings", ...IMAGE_INPUT_KEYS]);

/** Önerilenler önce, sonra kural setinin kalan komutları (sıra korunur). */
export function groupImageListingCommands<T extends { id: string }>(commands: readonly T[]): { recommended: T[]; other: T[] } {
  const rec = IMAGE_LISTING_COMMAND_IDS as readonly string[];
  return { recommended: commands.filter((c) => rec.includes(c.id)), other: commands.filter((c) => !rec.includes(c.id)) };
}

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
  /** Serbest metin: "6 in, 8 in, 30 cm" (listede olmayan boylar için). */
  sizes: string | null;
  /** Mağazanın boy listesinden seçilenler (ör. "12 inch / 30.5 cm"). */
  sizeLabels?: string[];
  /** Satılan sürümler; boş = tek sürüm (sürüm ekseni yok). */
  editions?: ImageListingEdition[];
  notes: string | null;
  /**
   * Diğer komutların istediği metin (mevcut ilan, rakip, maliyet, müşteri isteği…).
   * Komutun ürün/görsel dışındaki girdilerine olduğu gibi gider; boşsa null.
   */
  extra?: string | null;
}

export const IMAGE_LISTING_EDITIONS = ["SFW", "NSFW"] as const;
export type ImageListingEdition = (typeof IMAGE_LISTING_EDITIONS)[number];

/** Seçilen boylar + serbest metin, tekrarsız ve sırayla. */
export function sizeTextOf(fields: Pick<ImageListingFields, "sizes" | "sizeLabels">): string | null {
  const parts = [...(fields.sizeLabels ?? []), fields.sizes ?? ""].map((s) => s.trim()).filter(Boolean);
  return parts.length ? [...new Set(parts)].join(", ") : null;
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
    .slice(0, 40)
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
export function imageListingInputs(fields: ImageListingFields, images: ImageListingImage[], profile?: FigurePlaybookProfile, inputKeys: readonly string[] = []): Record<string, unknown> {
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
    editions: (fields.editions ?? []).filter((e) => (IMAGE_LISTING_EDITIONS as readonly string[]).includes(e)),
    sizes: parseSizeList(sizeTextOf(fields), profile),
    part_count: null,
    requires_assembly: null,
    included_parts: [],
    custom_scope: null,
    notes: t(fields.notes),
    source: "images_only",
  };
  const imageList = images.map((im, i) => ({ file: im.name || `image-${i + 1}`, order: i + 1, width_px: im.width, height_px: im.height, attached: true }));
  const extra = t(fields.extra);
  const out: Record<string, unknown> = { product, images: imageList, evidence: [] };
  for (const key of inputKeys) {
    if (key in out) continue;
    if ((IMAGE_INPUT_KEYS as readonly string[]).includes(key)) out[key] = imageList.length ? imageList : null;
    else if (!STRUCTURED_KEYS.has(key)) out[key] = extra;
  }
  return out;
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

/**
 * Görselden ilan promptu. `full` = tek seferde tam ilan (YENİ İLAN komutu + teslim yönergesi);
 * diğer kimlikler kural setindeki tek komuttur.
 */
export function composeImageListingPrompt(
  commandId: string,
  fields: ImageListingFields,
  images: ImageListingImage[],
  profile: FigurePlaybookProfile,
  inputKeys: readonly string[],
): { system: string; user: string; full: string } {
  const full = commandId === FULL_LISTING_ID;
  const p = composeFigureCommandPrompt(full ? "listing" : commandId, { inputs: imageListingInputs(fields, images, profile, inputKeys), settings: profileForPrompt(profile) }, profile);
  if (!full) return p;
  // Tek seferde teslim düz metin ister: panelin JSON şablon ipucu çıkarılır (çelişmesin)
  const body = p.user.replace(/\nPanel JSON modunda çıktı şablonu:\n[^\n]*/, "");
  const user = `${body}\n\n${SINGLE_SHOT_NOTE_TR}`;
  return { system: p.system, user, full: [p.system, "", "────────", "", user].join("\n") };
}
