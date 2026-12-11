/**
 * Pinterest Marketing Studio (spec §24). Saf iş mantığı: içerik paketi üretimi,
 * doğrulama, UTM, tekrar/spam kontrolü, zamanlama önerisi, iş akışı ve metrikler.
 * Yapay zekâ çağırmaz; aynı girdi → aynı çıktı.
 *
 * Kurallar:
 * - Müşteri metni doğal ABD İngilizcesi; yalnızca doğrulanmış iddialar.
 * - Görsel, onaylı mockup'tur (tercihen ayrıca render edilmiş 2:3). Desen değiştirilmez.
 * - Yayın kullanıcı işlemidir. Pinterest API bağlı değilken sistem yayın yapmış gibi davranmaz.
 * - Aynı içerik tekrar tekrar planlanmaz (spam önleme).
 */
import { TRADEMARK_TERMS } from "./listing-engine";
import { findUnverifiedClaims } from "./readiness";
import type { ProductType } from "./types";

// ───────────────────────────── Tipler ─────────────────────────────

export const PIN_CONTENT_TYPES = [
  "PRODUCT_SHOWCASE",
  "ROOM_INSPIRATION",
  "INTERIOR_IDEAS",
  "COLOR_PALETTE",
  "COLLECTION_SHOWCASE",
  "SEASONAL",
  "STYLING_GUIDE",
] as const;
export type PinContentType = (typeof PIN_CONTENT_TYPES)[number];

export const PIN_CONTENT_TYPE_LABELS: Record<PinContentType, string> = {
  PRODUCT_SHOWCASE: "Ürün vitrini",
  ROOM_INSPIRATION: "Oda ilhamı",
  INTERIOR_IDEAS: "İç mekân fikirleri",
  COLOR_PALETTE: "Renk paleti ilhamı",
  COLLECTION_SHOWCASE: "Koleksiyon vitrini",
  SEASONAL: "Sezonluk dekorasyon",
  STYLING_GUIDE: "Duvar kâğıdı stil rehberi",
};

export const PIN_STATUSES = ["DRAFT", "APPROVED", "SCHEDULED", "PUBLISHED", "FAILED", "ARCHIVED"] as const;
export type PinStatus = (typeof PIN_STATUSES)[number];
export const PIN_STATUS_LABELS: Record<PinStatus, string> = {
  DRAFT: "Taslak",
  APPROVED: "İçerik onaylı",
  SCHEDULED: "Zamanlandı",
  PUBLISHED: "Yayınlandı",
  FAILED: "Gönderim hatası",
  ARCHIVED: "Arşiv",
};

export type PublishMethod = "MANUAL" | "MAKE_WEBHOOK" | "PINTEREST_API";

export interface PinIssue {
  level: "error" | "warn" | "info";
  field: string;
  message: string;
}

export interface PinterestContent {
  id: string;
  productId: string;
  campaignId: string | null;
  mockupAssetId: string | null;
  contentType: PinContentType;
  title: string;
  description: string;
  keywords: string[];
  board: string | null;
  boardId: string | null;
  altText: string | null;
  destinationUrl: string | null;
  utm: Record<string, string>;
  status: PinStatus;
  scheduledFor: string | null;
  publishedAt: string | null;
  externalPinId: string | null;
  externalPinUrl: string | null;
  designVersion: number | null;
  listingVersionId: string | null;
  imageSha256: string | null;
  fingerprint: string | null;
  validationReport: { valid: boolean; issues: PinIssue[]; checkedAt: string } | Record<string, never>;
  notes: string | null;
  approvedAt: string | null;
  approvedBy: string | null;
  scheduledBy: string | null;
  publishedBy: string | null;
  publishMethod: PublishMethod | null;
  handoffAt: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PinterestBoard {
  id: string;
  name: string;
  description: string | null;
  topics: string[];
  externalBoardId: string | null;
  createdAt: string;
}

export interface PinMetric {
  id: string;
  contentId: string;
  periodStart: string;
  periodEnd: string;
  impressions: number | null;
  saves: number | null;
  pinClicks: number | null;
  outboundClicks: number | null;
  source: "MANUAL" | "CSV" | "PINTEREST_API";
  origin: "REAL" | "IMPORTED" | "DEMO";
  collectedAt: string;
}

/**
 * Pinterest metin sınırları. Başlık 100 ve açıklama 800 karakter Pinterest
 * yardım sayfasından (help.pinterest.com “Review Pin specs”, 2026-12-05);
 * açıklamanın ilk ~500 karakteri hedeflenir. Alt text 500 karakter.
 */
export const PIN_LIMITS = { title: 100, description: 800, descriptionTarget: 500, altText: 500, keywords: 10 } as const;

export const PIN_IMAGE = { width: 1000, height: 1500, aspect: 2 / 3 } as const;

// ───────────────────────────── Metin üretimi ─────────────────────────────

export interface PinCopyInput {
  productId: string;
  sku: string;
  name: string;
  productType: ProductType;
  primaryKeyword: string | null;
  secondaryKeywords: string[];
  targetRoom: string | null;
  designStyle: string | null;
  motifs: string[];
  paletteNames: string[];
  collectionName: string | null;
  /** Onaylı Etsy ilanının tag'leri (varsa). */
  listingTags: string[];
  hasSampleVariant: boolean;
  /** Sezon / özel gün adı (ör. "fall", "holiday"); yoksa genel ifade kullanılır. */
  season: string | null;
}

export interface PinCopy {
  title: string;
  description: string;
  keywords: string[];
  altText: string;
  /** Pano adı önerileri (mağaza panolarıyla eşleşenler önce). */
  boardSuggestions: string[];
}

const cap = (s: string) => s.replace(/\b\p{L}/gu, (c) => c.toUpperCase());
const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const lc = (s: string) => s.toLowerCase();
const uniq = <T,>(xs: T[]) => [...new Set(xs)];

function noun(t: ProductType) {
  if (t === "WALLPAPER_MURAL") return "wall mural";
  if (t === "SAMPLE") return "wallpaper sample";
  if (t === "STRIPE") return "striped wallpaper";
  return "wallpaper";
}

/** Sözcük sınırında keser; sonda yarım kelime bırakmaz. */
export function clip(s: string, max: number) {
  const t = s.replace(/\s+/g, " ").trim();
  if ([...t].length <= max) return t;
  const cut = [...t].slice(0, max).join("");
  const sp = cut.lastIndexOf(" ");
  return (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,;:–-]+$/, "");
}

const sentence = (...parts: (string | null | false | undefined)[]) => parts.filter(Boolean).join(" ").replace(/\s+/g, " ").trim();

export function generatePinCopy(i: PinCopyInput, type: PinContentType): PinCopy {
  const n = noun(i.productType);
  const style = clean(i.designStyle);
  const room = clean(i.targetRoom);
  const motif = i.motifs[0] ? clean(i.motifs[0]) : "";
  const color = i.paletteNames[0] ? clean(i.paletteNames[0]) : "";
  const colors = i.paletteNames.slice(0, 3).map(clean).filter(Boolean);
  const primary = clean(i.primaryKeyword) || sentence(style, motif, n);
  const roomPhrase = room || "accent wall";
  const season = clean(i.season) || "seasonal";
  const coll = clean(i.collectionName);
  const sample = i.hasSampleVariant ? "Order a sample first to check colors in your own light." : "";
  const mockupNote = "Room images are digital mockups.";

  let title: string;
  let body: string;
  switch (type) {
    case "PRODUCT_SHOWCASE":
      title = `${cap(primary)} | ${i.name}`;
      body = sentence(`${i.name} is ${/^[aeiou]/i.test(style || n) ? "an" : "a"} ${style ? lc(style) + " " : ""}${n}${motif ? ` featuring ${i.motifs.slice(0, 3).map(clean).join(", ")}` : ""}.`, room ? `Designed for ${lc(room)} walls.` : "", sample, mockupNote);
      break;
    case "ROOM_INSPIRATION":
      title = `${cap(roomPhrase)} Ideas With ${cap(style || motif || "Patterned")} ${cap(n)}`;
      body = sentence(`Looking for ${lc(roomPhrase)} inspiration? See how ${i.name} changes the mood of a room${colors.length ? ` with ${colors.join(", ")} tones` : ""}.`, sample, mockupNote);
      break;
    case "INTERIOR_IDEAS":
      title = `${cap(style || "Modern")} Interior Idea: ${cap(motif || "Statement")} Wall`;
      body = sentence(`An easy interior design idea: one ${style ? lc(style) + " " : ""}${n} wall instead of a full renovation.`, room ? `Works well in a ${lc(room)}.` : "Works well on an accent wall.", `Featured: ${i.name}.`, mockupNote);
      break;
    case "COLOR_PALETTE":
      title = `${colors.length ? colors.map(cap).join(" + ") : cap(color || "Color")} Palette for Your Walls`;
      body = sentence(`Color palette inspiration${colors.length ? `: ${colors.join(", ")}` : ""}.`, `${i.name} pulls these shades into one ${n}.`, room ? `Pair it with ${lc(room)} textiles in the same tones.` : "Pair it with textiles in the same tones.", sample);
      break;
    case "COLLECTION_SHOWCASE":
      title = coll ? `${cap(coll)} Collection | ${cap(n)}` : `${cap(style || "Studio")} ${cap(n)} Collection`;
      body = sentence(`From the ${coll || "Vesper Fern"} collection: ${i.name}.`, style ? `${cap(style)} patterns drawn in our studio.` : "Original patterns drawn in our studio.", mockupNote);
      break;
    case "SEASONAL":
      title = `${cap(season)} Decor Idea: ${cap(motif || style || "Patterned")} ${cap(n)}`;
      body = sentence(`Refresh your space for ${lc(season === "seasonal" ? "the new season" : season)} with ${i.name}.`, room ? `A ${lc(room)} wall that sets the tone.` : "One wall that sets the tone.", sample, mockupNote);
      break;
    case "STYLING_GUIDE":
      title = `How to Style ${cap(style || motif || "Patterned")} ${cap(n)}`;
      body = sentence(
        `Styling tips for ${i.name}:`,
        colors.length ? `repeat ${colors[0]} in pillows or art;` : "repeat one pattern color in pillows or art;",
        "keep nearby walls calm;",
        room ? `let it frame the focal point of your ${lc(room)}.` : "let it frame the focal point of the room.",
        mockupNote,
      );
      break;
  }
  const keywords = uniq(
    [primary, ...i.secondaryKeywords, ...i.listingTags, style && `${style} ${n}`, motif && `${motif} ${n}`, room && `${room} ideas`, color && `${color} decor`]
      .filter((k): k is string => Boolean(k))
      .map((k) => lc(clean(k)))
      .filter((k) => k.length >= 3),
  ).slice(0, PIN_LIMITS.keywords);
  // Anahtar ifadeleri açıklamanın sonunda doğal bir cümleyle anılır (hashtag listesi değil)
  const kwLine = keywords.length > 1 ? `Ideas for ${keywords.slice(0, 3).join(", ")}.` : "";
  const description = clip(sentence(body, kwLine), PIN_LIMITS.descriptionTarget);
  const altText = clip(
    sentence(`Pinterest image of ${i.name}, ${style ? lc(style) + " " : ""}${n}${motif ? ` with ${lc(motif)} motifs` : ""}${colors.length ? ` in ${colors.join(", ")}` : ""}${room ? `, shown on a ${lc(room)} wall` : ""} (digital room mockup).`),
    PIN_LIMITS.altText,
  );
  const boardSuggestions = uniq(
    [
      type === "COLOR_PALETTE" && colors.length ? `${cap(colors[0])} Color Palettes` : null,
      type === "SEASONAL" ? `${cap(season === "seasonal" ? "Seasonal" : season)} Home Decor` : null,
      coll ? `${cap(coll)} Collection` : null,
      room ? `${cap(room)} Wallpaper Ideas` : null,
      style ? `${cap(style)} Interiors` : null,
      i.productType === "WALLPAPER_MURAL" ? "Wall Mural Ideas" : "Accent Wall Wallpaper",
    ].filter((b): b is string => Boolean(b)),
  ).slice(0, 4);
  return { title: clip(title, PIN_LIMITS.title), description, keywords, altText, boardSuggestions };
}

/** Mağazanın panoları arasından içerik için en uygun olanları sıralar (ad/konu kelime örtüşmesi). */
const GENERIC = new Set(["ideas", "idea", "wallpaper", "wallpapers", "decor", "home", "wall", "walls", "inspiration", "for", "the", "and", "with", "your", "design", "interiors"]);

export function rankBoards(boards: Pick<PinterestBoard, "id" | "name" | "topics">[], copy: Pick<PinCopy, "keywords" | "boardSuggestions">): { id: string; name: string; score: number }[] {
  const meaningful = (s: string) => words(s).filter((w) => !GENERIC.has(w));
  const want = new Set([...copy.keywords, ...copy.boardSuggestions].flatMap(meaningful));
  return boards
    .map((b) => {
      const have = new Set([b.name, ...b.topics].flatMap(meaningful));
      let score = 0;
      for (const w of have) if (want.has(w)) score++;
      return { id: b.id, name: b.name, score };
    })
    .filter((b) => b.score > 0)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

// ───────────────────────────── Bağlantı ve UTM ─────────────────────────────

/** Etsy ilan URL'sinden veya düz sayıdan ilan ID'si çıkarır. */
export function parseEtsyListingId(input: string): string | null {
  const t = input.trim();
  if (/^\d{6,15}$/.test(t)) return t;
  try {
    const u = new URL(t);
    if (!/(^|\.)etsy\.com$/i.test(u.hostname)) return null;
    const m = u.pathname.match(/\/listing\/(\d{6,15})/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

export const etsyListingUrl = (id: string) => `https://www.etsy.com/listing/${id}`;
export const etsyShopUrl = (shopName: string) => `https://www.etsy.com/shop/${encodeURIComponent(shopName.trim())}`;

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 60);

export function buildUtm(i: { sku: string; contentType: PinContentType; campaign?: string | null; variant?: number }): Record<string, string> {
  return {
    utm_source: "pinterest",
    utm_medium: "social",
    utm_campaign: slug(i.campaign || i.sku),
    utm_content: `${slug(i.contentType)}${i.variant && i.variant > 1 ? `-v${i.variant}` : ""}`,
  };
}

export function withUtm(base: string, utm: Record<string, string>): string {
  const u = new URL(base);
  for (const [k, v] of Object.entries(utm)) if (v) u.searchParams.set(k, v);
  return u.toString();
}

// ───────────────────────────── Tekrar / spam kontrolü ─────────────────────────────

function words(s: string): string[] {
  return lc(s).match(/[\p{L}\d]{3,}/gu) ?? [];
}

/** İki metnin kelime kümesi benzerliği (Jaccard, 0–1). */
export function textSimilarity(a: string, b: string): number {
  const A = new Set(words(a));
  const B = new Set(words(b));
  if (A.size === 0 && B.size === 0) return 1;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}

/** Görsel + normalize metin parmak izi: aynı pin tekrarını yakalar. */
export function pinFingerprint(p: { title: string; description: string; mockupAssetId: string | null; destinationUrl: string | null }): string {
  const norm = (s: string) => words(s).sort().join(" ");
  let h = 2166136261;
  const str = [p.mockupAssetId ?? "", norm(p.title), norm(p.description), (p.destinationUrl ?? "").split("?")[0]].join("|");
  for (let k = 0; k < str.length; k++) {
    h ^= str.charCodeAt(k);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/**
 * Tekrar/spam kuralları (kural tabanlı; Pinterest'in yayımladığı bir sınır değildir):
 * 1. Aynı parmak izi başka aktif pinde varsa → hata.
 * 2. Aynı ürünün başka pini ile metin benzerliği ≥ 0.9 → hata; ≥ 0.7 → uyarı.
 * 3. Aynı görsel aynı panoya 30 gün içinde zaten planlı/yayınlıysa → hata (zamanlamada).
 * 4. Aynı ürün için 24 saat içinde başka pin planlıysa → hata (zamanlamada).
 * 5. Aynı gün mağaza genelinde 10'dan fazla pin → uyarı.
 */
export const SPAM_RULES = { nearDuplicate: 0.9, similar: 0.7, sameImageBoardDays: 30, sameProductHours: 24, maxPerDay: 10 } as const;

type Comparable = Pick<PinterestContent, "id" | "productId" | "title" | "description" | "mockupAssetId" | "destinationUrl" | "status" | "scheduledFor" | "publishedAt" | "boardId" | "board" | "fingerprint">;

const live = (p: Comparable) => p.status !== "ARCHIVED" && p.status !== "FAILED";

export function checkRepetition(candidate: Comparable, others: Comparable[]): PinIssue[] {
  const issues: PinIssue[] = [];
  const fp = pinFingerprint(candidate);
  for (const o of others) {
    if (o.id === candidate.id || !live(o)) continue;
    if ((o.fingerprint ?? pinFingerprint(o)) === fp) {
      issues.push({ level: "error", field: "repetition", message: `Aynı görsel ve metin başka bir pinde var (“${o.title}”). Tekrarlanan içerik spam sayılır.` });
      continue;
    }
    if (o.productId !== candidate.productId) continue;
    const sim = Math.max(textSimilarity(candidate.title, o.title), textSimilarity(candidate.description, o.description));
    if (sim >= SPAM_RULES.nearDuplicate) issues.push({ level: "error", field: "repetition", message: `Metin “${o.title}” pini ile neredeyse aynı (%${Math.round(sim * 100)} benzer). Farklı bir açı yazın.` });
    else if (sim >= SPAM_RULES.similar) issues.push({ level: "warn", field: "repetition", message: `Metin “${o.title}” pinine çok benziyor (%${Math.round(sim * 100)}).` });
  }
  return issues;
}

const when = (p: Comparable) => p.scheduledFor ?? p.publishedAt;
const sameBoard = (a: Comparable, b: Comparable) => (a.boardId && a.boardId === b.boardId) || (!!a.board && !!b.board && lc(a.board) === lc(b.board));

/** Belirli bir zamana planlamanın tekrar kurallarına uyup uymadığını kontrol eder. */
export function checkSchedule(candidate: Comparable, atIso: string, others: Comparable[]): PinIssue[] {
  const issues: PinIssue[] = [];
  const at = Date.parse(atIso);
  const day = atIso.slice(0, 10);
  let sameDay = 0;
  for (const o of others) {
    if (o.id === candidate.id || !live(o) || !(o.status === "SCHEDULED" || o.status === "PUBLISHED")) continue;
    const t = when(o);
    if (!t) continue;
    const diffH = Math.abs(Date.parse(t) - at) / 3_600_000;
    if (t.slice(0, 10) === day) sameDay++;
    if (o.productId === candidate.productId && diffH < SPAM_RULES.sameProductHours)
      issues.push({ level: "error", field: "schedule", message: `Aynı ürünün başka bir pini ${Math.round(diffH)} saat arayla planlı (“${o.title}”). En az ${SPAM_RULES.sameProductHours} saat aralık bırakın.` });
    if (candidate.mockupAssetId && o.mockupAssetId === candidate.mockupAssetId && sameBoard(candidate, o) && diffH < SPAM_RULES.sameImageBoardDays * 24)
      issues.push({ level: "error", field: "schedule", message: `Aynı görsel aynı panoya ${Math.round(diffH / 24)} gün arayla planlı. ${SPAM_RULES.sameImageBoardDays} gün içinde tekrar edilmez.` });
  }
  if (sameDay >= SPAM_RULES.maxPerDay) issues.push({ level: "warn", field: "schedule", message: `Bu gün için zaten ${sameDay} pin planlı.` });
  return issues;
}

// ───────────────────────────── Doğrulama ─────────────────────────────

export interface PinValidationContext {
  productType: ProductType;
  approvedClaims: string[];
  competitorNames: string[];
  /** Seçilen görsel: onaylı mockup mu, formatı ve tasarım sürümü. */
  image: { status: string; format: string; designVersion: number; aiRoom: boolean } | null;
  currentDesignVersion: number;
}

export interface PinDraft {
  title: string;
  description: string;
  altText: string | null;
  keywords: string[];
  destinationUrl: string | null;
  utm: Record<string, string>;
  board: string | null;
}

export function validatePin(d: PinDraft, ctx: PinValidationContext): { valid: boolean; issues: PinIssue[] } {
  const issues: PinIssue[] = [];
  const tl = [...d.title.trim()].length;
  if (tl === 0) issues.push({ level: "error", field: "title", message: "Başlık boş olamaz." });
  if (tl > PIN_LIMITS.title) issues.push({ level: "error", field: "title", message: `Başlık ${tl} karakter (Pinterest sınırı ${PIN_LIMITS.title}).` });
  const dl = [...d.description.trim()].length;
  if (dl === 0) issues.push({ level: "error", field: "description", message: "Açıklama boş olamaz." });
  if (dl > PIN_LIMITS.description) issues.push({ level: "error", field: "description", message: `Açıklama ${dl} karakter (Pinterest sınırı ${PIN_LIMITS.description}).` });
  else if (dl > PIN_LIMITS.descriptionTarget) issues.push({ level: "warn", field: "description", message: `Açıklama ${dl} karakter; ilk ${PIN_LIMITS.descriptionTarget} karakter hedeflenir.` });
  if (!d.altText?.trim()) issues.push({ level: "warn", field: "altText", message: "Alt text yok (erişilebilirlik ve arama için önerilir)." });
  else if ([...d.altText].length > PIN_LIMITS.altText) issues.push({ level: "error", field: "altText", message: `Alt text ${PIN_LIMITS.altText} karakteri aşıyor.` });
  if (d.keywords.length > PIN_LIMITS.keywords) issues.push({ level: "warn", field: "keywords", message: `${d.keywords.length} anahtar ifade; ${PIN_LIMITS.keywords} ile sınırlı tutun.` });
  if (/#\w/.test(d.description)) issues.push({ level: "warn", field: "description", message: "Hashtag kullanılmış; doğal cümleler tercih edilir." });

  const all = [d.title, d.description, d.altText ?? "", ...d.keywords].join("\n");
  for (const c of findUnverifiedClaims(all, ctx.approvedClaims)) issues.push({ level: "error", field: "claims", message: `Doğrulanmamış iddia: “${c}”.` });
  for (const n of ctx.competitorNames) if (n.trim().length >= 3 && lc(all).includes(lc(n.trim()))) issues.push({ level: "error", field: "competitors", message: `Rakip adı geçiyor: “${n}”.` });
  const tm = all.match(TRADEMARK_TERMS);
  if (tm) issues.push({ level: "error", field: "trademark", message: `Marka/telifli ifade: “${tm[0]}”.` });
  const mural = ctx.productType === "WALLPAPER_MURAL";
  if (!mural && /\bmurals?\b/i.test(d.title)) issues.push({ level: "error", field: "title", message: "Seamless ürün pininde “mural” geçiyor (seamless ve mural karışmaz)." });
  if (mural && /\bseamless\b/i.test(all)) issues.push({ level: "error", field: "description", message: "Mural pininde “seamless” geçiyor." });

  if (!d.destinationUrl) issues.push({ level: "error", field: "destinationUrl", message: "Hedef bağlantı yok. Etsy ilan bağlantısını girin." });
  else {
    try {
      const u = new URL(d.destinationUrl);
      if (u.protocol !== "https:") issues.push({ level: "error", field: "destinationUrl", message: "Hedef bağlantı https olmalı." });
      if (!/(^|\.)etsy\.com$/i.test(u.hostname)) issues.push({ level: "warn", field: "destinationUrl", message: "Hedef Etsy dışında bir alan adı." });
      else if (!/\/listing\/\d+/.test(u.pathname)) issues.push({ level: "warn", field: "destinationUrl", message: "Hedef ilan değil mağaza sayfası; ilan bağlantısı dönüşüm için daha iyidir." });
      if (!u.searchParams.get("utm_source")) issues.push({ level: "warn", field: "utm", message: "UTM parametresi yok." });
    } catch {
      issues.push({ level: "error", field: "destinationUrl", message: "Hedef bağlantı geçerli bir URL değil." });
    }
  }
  if (!d.board?.trim()) issues.push({ level: "warn", field: "board", message: "Pano seçilmedi." });

  if (!ctx.image) issues.push({ level: "error", field: "image", message: "Pin görseli seçilmedi (onaylı mockup gerekli)." });
  else {
    if (ctx.image.status !== "APPROVED") issues.push({ level: "error", field: "image", message: "Seçilen mockup onaylı değil (Mockup stüdyosu görsel kontrolü)." });
    if (ctx.image.designVersion !== ctx.currentDesignVersion) issues.push({ level: "error", field: "image", message: `Görsel Design v${ctx.image.designVersion} için; ürün v${ctx.currentDesignVersion}.` });
    if (ctx.image.format !== "PORTRAIT_2_3") issues.push({ level: "warn", field: "image", message: "Görsel 2:3 dikey değil. Pinterest için Mockup stüdyosu'da “2:3 dikey Pinterest” formatında ayrı render önerilir (4:3 kırpılmaz)." });
    if (ctx.image.aiRoom && !/mockup/i.test(all)) issues.push({ level: "warn", field: "image", message: "Oda görseli AI üretimi; metinde dijital mockup olduğu belirtilmemiş." });
  }
  return { valid: !issues.some((i) => i.level === "error"), issues };
}

// ───────────────────────────── İş akışı ─────────────────────────────

export type PinAction = "APPROVE" | "SCHEDULE" | "UNSCHEDULE" | "HANDOFF" | "MARK_PUBLISHED" | "MARK_FAILED" | "ARCHIVE" | "EDIT";

const ALLOWED: Record<PinAction, PinStatus[]> = {
  EDIT: ["DRAFT", "APPROVED", "SCHEDULED", "FAILED"],
  APPROVE: ["DRAFT", "FAILED"],
  SCHEDULE: ["APPROVED", "SCHEDULED", "FAILED"],
  UNSCHEDULE: ["SCHEDULED"],
  HANDOFF: ["SCHEDULED"],
  MARK_PUBLISHED: ["APPROVED", "SCHEDULED"],
  MARK_FAILED: ["SCHEDULED"],
  ARCHIVE: ["DRAFT", "APPROVED", "SCHEDULED", "PUBLISHED", "FAILED"],
};

export function canTransition(from: PinStatus, action: PinAction): boolean {
  return ALLOWED[action].includes(from);
}

/** İş akışı adımları (spec §24): Ürün onaylı → İçerik → Onay → Zamanlama → Yayın → Ölçüm. */
export function pipelineStage(p: Pick<PinterestContent, "status">, hasMetrics: boolean): number {
  if (p.status === "PUBLISHED") return hasMetrics ? 5 : 4;
  if (p.status === "SCHEDULED") return 3;
  if (p.status === "APPROVED") return 2;
  return 1;
}
export const PIPELINE_LABELS = ["Ürün onaylı", "İçerik oluşturuldu", "İçerik onaylı", "Zamanlandı", "Yayınlandı", "Performans ölçülüyor"];

// ───────────────────────────── Zamanlama önerisi ─────────────────────────────

/** Bir saat diliminde yerel tarih/saat → UTC ISO. */
export function zonedToUtc(y: number, m: number, d: number, h: number, min: number, timeZone: string): string {
  const guess = Date.UTC(y, m - 1, d, h, min);
  const offset = (t: number) => {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
        .formatToParts(new Date(t))
        .filter((p) => p.type !== "literal")
        .map((p) => [p.type, Number(p.value)]),
    ) as Record<string, number>;
    return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute) - t;
  };
  let t = guess - offset(guess);
  t = guess - offset(t);
  return new Date(t).toISOString();
}

export function localParts(iso: string, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short" })
      .formatToParts(new Date(iso))
      .filter((p) => p.type !== "literal")
      .map((p) => [p.type, p.value]),
  ) as Record<string, string>;
  return { y: Number(parts.year), m: Number(parts.month), d: Number(parts.day), h: Number(parts.hour), min: Number(parts.minute), weekday: parts.weekday };
}

export const SCHEDULE_TZ = "America/New_York";
/**
 * Varsayılan yayın saatleri (ABD Doğu, yerel). Kural tabanlı başlangıç
 * varsayımıdır; mağazanın kendi pin metrikleri biriktikçe gözden geçirilmelidir.
 */
export const DEFAULT_SLOTS_ET = [
  { h: 20, min: 30 },
  { h: 13, min: 0 },
] as const;

/** Kurallara uyan ilk `count` zaman dilimini önerir (bugünden sonraki 21 gün). */
export function suggestScheduleSlots(candidate: Comparable, others: Comparable[], nowIso: string, count = 3, timeZone = SCHEDULE_TZ): string[] {
  const out: string[] = [];
  const now = Date.parse(nowIso);
  const start = localParts(nowIso, timeZone);
  for (let day = 0; day < 21 && out.length < count; day++) {
    const base = new Date(Date.UTC(start.y, start.m - 1, start.d + day));
    for (const s of DEFAULT_SLOTS_ET) {
      const iso = zonedToUtc(base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate(), s.h, s.min, timeZone);
      if (Date.parse(iso) < now + 3_600_000) continue;
      if (checkSchedule(candidate, iso, others).some((i) => i.level === "error")) continue;
      out.push(iso);
      break; // günde en fazla bir öneri
    }
  }
  return out;
}

// ───────────────────────────── Metrikler ─────────────────────────────

export interface PinPerformance {
  impressions: number | null;
  saves: number | null;
  pinClicks: number | null;
  outboundClicks: number | null;
  /** outbound / impressions; veri yoksa null. */
  outboundCtr: number | null;
  saveRate: number | null;
  periods: number;
}

/** Eksik metrik 0 sayılmaz: bir alanın hiç verisi yoksa toplam null kalır. Demo kayıtlar hariç tutulur. */
export function summarizePinMetrics(rows: Pick<PinMetric, "impressions" | "saves" | "pinClicks" | "outboundClicks" | "origin">[], includeDemo = false): PinPerformance {
  const use = rows.filter((r) => includeDemo || r.origin !== "DEMO");
  const sum = (k: "impressions" | "saves" | "pinClicks" | "outboundClicks") => {
    const v = use.map((r) => r[k]).filter((x): x is number => x !== null && x !== undefined);
    return v.length ? v.reduce((a, b) => a + b, 0) : null;
  };
  // Oranlar yalnızca iki alanın da bulunduğu dönemlerden hesaplanır
  const ratio = (k: "saves" | "outboundClicks") => {
    const both = use.filter((r) => r[k] !== null && r.impressions !== null && r.impressions > 0);
    if (!both.length) return null;
    const imp = both.reduce((a, r) => a + (r.impressions as number), 0);
    return imp > 0 ? both.reduce((a, r) => a + (r[k] as number), 0) / imp : null;
  };
  return { impressions: sum("impressions"), saves: sum("saves"), pinClicks: sum("pinClicks"), outboundClicks: sum("outboundClicks"), outboundCtr: ratio("outboundClicks"), saveRate: ratio("saves"), periods: use.length };
}

/** Pinterest pin URL'sinden pin ID'si. */
export function parsePinId(input: string): string | null {
  const t = input.trim();
  if (/^\d{6,25}$/.test(t)) return t;
  try {
    const u = new URL(t);
    if (!/(^|\.)pinterest\.[a-z.]+$/i.test(u.hostname) && u.hostname !== "pin.it") return null;
    const m = u.pathname.match(/\/pin\/(\d{6,25})/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

// ───────────────────────────── Make.com aktarımı ─────────────────────────────

export interface MakeHandoffPayload {
  event: "pinterest.pin.scheduled";
  version: 1;
  shop: string;
  contentId: string;
  sku: string;
  contentType: PinContentType;
  title: string;
  description: string;
  altText: string | null;
  link: string;
  board: string | null;
  boardExternalId: string | null;
  scheduledFor: string;
  image: { filename: string; mimeType: "image/jpeg"; width: number; height: number; sha256: string | null; base64: string };
  /** Akışın yayın sonrası bildirmesi gereken bilgi. */
  note: string;
}

export function buildMakePayload(i: Omit<MakeHandoffPayload, "event" | "version" | "note">): MakeHandoffPayload {
  return {
    event: "pinterest.pin.scheduled",
    version: 1,
    ...i,
    note: "Craftspire bu pini yayınlanmış saymaz. Yayından sonra pin URL'si panelde “Yayınlandı olarak işaretle” ile girilmelidir.",
  };
}
