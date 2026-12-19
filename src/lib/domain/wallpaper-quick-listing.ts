/**
 * Görselden duvar kâğıdı ilanı: ürün kartı açmadan, yüklenen desen/mockup görselleri
 * (AI inceler) ve isteğe bağlı kısa bilgilerle Vesper Fern kural setinin ilan promptları hazırlanır.
 * Saf mantık; hiçbir şey kaydedilmez veya yayımlanmaz. Bilinmeyen alanlar null kalır
 * (asla tahmin veya 0 değil); ölçü ve malzemeler doğrulanmamış ("bekleyen") gider.
 */
import { SINGLE_SHOT_NOTE_TR, type ImageListingImage } from "./figure-image-listing";
import { composeWallpaperCommandPrompt, selectableWallpaperCommands, type ComposedWallpaperPrompt, type WallpaperCommand, type WallpaperPromptFacts } from "./wallpaper-playbook";

/** İlan metniyle ilgili promptlar: seçicide "İlan" grubunda üstte; diğer promptlar da seçilebilir. */
export const QUICK_WALLPAPER_COMMAND_IDS = ["listing", "tags", "full_package", "audit", "size_card", "card"] as const;
export type QuickWallpaperCommandId = (typeof QUICK_WALLPAPER_COMMAND_IDS)[number];

export interface QuickWallpaperFields {
  name: string | null;
  kind: "SEAMLESS" | "MURAL" | null;
  primaryKeyword: string | null;
  style: string | null;
  targetRoom: string | null;
  /** Virgülle ayrılmış. */
  motifs: string | null;
  palette: string | null;
  background: string | null;
  repeatWidthIn: number | null;
  repeatHeightIn: number | null;
  /** Virgül veya satırla ayrılmış ölçüler: "24 in x 108 in, Sample 8.5 x 11". */
  /** Listede olmayan ölçüler (serbest metin, doğrulanmamış). */
  sizes: string | null;
  /** Listede olmayan malzemeler (serbest metin, doğrulanmamış). */
  materials: string | null;
  /** Mağazanın ölçü listesinden seçilenler (etiket). */
  sizeLabels?: string[];
  /** Mağazanın malzeme listesinden seçilenler (ad). */
  materialLabels?: string[];
  notes: string | null;
  /** Var olan ilanı düzenlemek / denetlemek için (isteğe bağlı). */
  currentTitle: string | null;
  currentTags: string | null;
  currentDescription: string | null;
}

export const EMPTY_QUICK_WALLPAPER: QuickWallpaperFields = {
  name: null,
  kind: null,
  primaryKeyword: null,
  style: null,
  targetRoom: null,
  motifs: null,
  palette: null,
  background: null,
  repeatWidthIn: null,
  repeatHeightIn: null,
  sizes: null,
  materials: null,
  notes: null,
  currentTitle: null,
  currentTags: null,
  currentDescription: null,
};

const t = (v: string | null | undefined) => v?.trim() || null;
const list = (v: string | null | undefined, sep: RegExp = /[,;\n]+/) =>
  (v ?? "")
    .split(sep)
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 30);
const pos = (n: number | null | undefined) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null);

/** Kural setindeki ilan promptları (sürümde yoksa boş: önceki düzen). */
export function quickWallpaperCommands(version: string | null | undefined): readonly WallpaperCommand[] {
  return selectableWallpaperCommands(version).filter((c) => (QUICK_WALLPAPER_COMMAND_IDS as readonly string[]).includes(c.id));
}

/** Seçici: ilan promptları önce, sonra kalan tüm promptlar (eğitim örneği hariç). */
export function groupedWallpaperCommands(version: string | null | undefined): { recommended: WallpaperCommand[]; other: WallpaperCommand[] } {
  const all = selectableWallpaperCommands(version);
  const rec = QUICK_WALLPAPER_COMMAND_IDS as readonly string[];
  return { recommended: all.filter((c) => rec.includes(c.id)), other: all.filter((c) => !rec.includes(c.id)) };
}

/** Mağaza kataloğundan seçilebilir ölçü/malzeme; doğrulama durumu sunucudaki kayıttan gelir. */
export interface QuickWallpaperCatalog {
  sizes: { label: string; verified: boolean; kind: string }[];
  materials: { label: string; verified: boolean }[];
}

/** Türe uyan ölçüler: SEAMLESS → panel, rulo, numune; MURAL → mural, numune; bilinmiyor → hepsi. */
export function sizesForKind<T extends { kind: string }>(sizes: readonly T[], kind: QuickWallpaperFields["kind"]): T[] {
  if (kind === "SEAMLESS") return sizes.filter((s) => s.kind !== "MURAL");
  if (kind === "MURAL") return sizes.filter((s) => s.kind === "MURAL" || s.kind === "SAMPLE");
  return [...sizes];
}

const KIND_ORDER = ["PANEL", "ROLL", "MURAL", "SAMPLE"];

/** Mağazanın etkin duvar kâğıdı ölçüleri (figür boyları hariç) ve malzemeleri; doğrulama kayıttan. */
export function wallpaperCatalogOf(
  sizes: readonly { label: string; kind: string; widthIn: number; heightIn: number | null; verification: string; active: boolean }[],
  materials: readonly { name: string; verification: string; active: boolean }[],
): QuickWallpaperCatalog {
  const rank = (k: string) => (KIND_ORDER.indexOf(k) === -1 ? KIND_ORDER.length : KIND_ORDER.indexOf(k));
  return {
    sizes: sizes
      .filter((s) => s.active && s.kind !== "FIGURE_HEIGHT")
      .sort((a, b) => rank(a.kind) - rank(b.kind) || a.widthIn - b.widthIn || (a.heightIn ?? 0) - (b.heightIn ?? 0))
      .map((s) => ({ label: s.label, verified: s.verification === "VERIFIED", kind: s.kind })),
    materials: materials.filter((m) => m.active).map((m) => ({ label: m.name, verified: m.verification === "VERIFIED" })),
  };
}

/** Seçilen katalog kayıtları (katalog sırası, doğrulama durumu kayıttan) + serbest metin (bekleyen). */
function pick(selected: string[] | undefined, catalog: { label: string; verified: boolean }[], free: string | null): { label: string; verified: boolean }[] {
  const chosen = catalog.filter((c) => (selected ?? []).includes(c.label)).map(({ label, verified }) => ({ label, verified }));
  const known = new Set(chosen.map((c) => c.label));
  return [
    ...chosen,
    ...list(free)
      .filter((l) => !known.has(l))
      .map((label) => ({ label, verified: false })),
  ];
}

/** Formdan prompt verisi: yalnız girilen bilgi; katalog dışı ölçü ve malzemeler doğrulanmamış. */
export function quickWallpaperFacts(
  fields: QuickWallpaperFields,
  images: ImageListingImage[],
  catalog: QuickWallpaperCatalog = { sizes: [], materials: [] },
): WallpaperPromptFacts {
  const kind = fields.kind;
  const w = pos(fields.repeatWidthIn);
  const h = pos(fields.repeatHeightIn);
  const title = t(fields.currentTitle);
  const description = t(fields.currentDescription);
  const tags = list(fields.currentTags);
  return {
    name: t(fields.name) ?? "",
    sku: null,
    productType: kind === "MURAL" ? "WALLPAPER_MURAL" : kind === "SEAMLESS" ? "SEAMLESS_WALLPAPER" : "UNKNOWN",
    repeatType: kind === "MURAL" ? "NONE" : null,
    repeatWidthIn: kind === "MURAL" ? null : w,
    repeatHeightIn: kind === "MURAL" ? null : h,
    primaryKeyword: t(fields.primaryKeyword),
    designStyle: t(fields.style),
    targetRoom: t(fields.targetRoom),
    motifs: list(fields.motifs),
    paletteNames: list(fields.palette),
    background: t(fields.background),
    physicalScale: null,
    designVersion: 1,
    sourceFile: images[0]?.name || null,
    // Seamless ve mural karışmaz: yalnız seçilen türe uyan katalog ölçüleri girer
    sizes: pick(fields.sizeLabels, sizesForKind(catalog.sizes, kind), fields.sizes),
    materials: pick(fields.materialLabels, catalog.materials, fields.materials).map(({ label, verified }) => ({ name: label, verified })),
    hasSample: null,
    listing: title || description || tags.length ? { title: title ?? "", tags, description: description ?? "" } : null,
    kind,
    notes: t(fields.notes),
    images: images.map((im, i) => ({ file: im.name || `image-${i + 1}`, order: i + 1, width_px: im.width, height_px: im.height })),
    source: "images_only",
  };
}

/** AI ile oluşturmada modele eklenen kısa yönerge. */
export const QUICK_WALLPAPER_AI_NOTE =
  "Ürün kartı panelde açılmadı. Görseller bu mesaja eklidir (sıra: images listesi): motif, renk, stil, SEAMLESS/MURAL ve oda kullanımını önce görsellerden çıkar, kartta verilen bilgiyle birleştir. Görselde görünmeyen veya kartta verilmeyen ölçü, malzeme, üretici ve tekrar bilgisini uydurma; bilinmiyorsa belirt. Çıktı yalnız taslaktır.";

/** Varsayılan mod: tek istekte tam ilan (20 İLAN + son kontrol özeti + tek seferde teslim). */
export const WALLPAPER_FULL_LISTING_ID = "full";

const WALLPAPER_FULL_AUDIT_TR =
  "Son bölümde ilanı kısa KONTROL tablosuyla denetle: başlık, 13 etiket, ölçü/malzeme, panel veya set, beyanlar; durumları GEÇTİ, HATA, DOĞRULANMADI. Gereken kanıtlar eksikse sonucu TASLAK yaz.";

/** `full` = tek seferde tam ilan; diğer kimlikler kural setindeki tek prompttur. */
export function composeQuickWallpaperPrompt(commandId: string, facts: WallpaperPromptFacts, version: string): ComposedWallpaperPrompt {
  if (commandId !== WALLPAPER_FULL_LISTING_ID) return composeWallpaperCommandPrompt(commandId, facts, version);
  const p = composeWallpaperCommandPrompt("listing", facts, version);
  const user = `${p.user}\n\n${WALLPAPER_FULL_AUDIT_TR}\n${SINGLE_SHOT_NOTE_TR}`;
  return { ...p, id: WALLPAPER_FULL_LISTING_ID, label: "Tam ilan (tek seferde)", user, full: [p.system, "", "────────", "", user].join("\n") };
}
