/**
 * Etsy ilan alanı doğrulaması (spec §20).
 * Limitler yapılandırılabilir; varsayılanlar Etsy'nin yayımlanmış kurallarına
 * göre başlangıç değerleridir ve docs/DATA_SOURCE_POLICY.md'deki doğrulama
 * sürecine tabidir.
 */

export interface EtsyListingLimits {
  maxTags: number;
  maxTagLength: number;
  maxTitleLength: number;
  /** Etiketlerde izin verilen karakterler. */
  tagPattern: RegExp;
  verifiedAt: string | null;
}

export const DEFAULT_ETSY_LIMITS: EtsyListingLimits = {
  maxTags: 13,
  maxTagLength: 20,
  maxTitleLength: 140,
  tagPattern: /^[\p{L}\p{N} '\-™©®]+$/u,
  verifiedAt: null,
};

export interface TagIssue {
  tag: string;
  index: number;
  problem: "TOO_LONG" | "EMPTY" | "INVALID_CHARS" | "DUPLICATE";
  length: number;
}

export interface TagValidation {
  valid: boolean;
  count: number;
  lengths: { tag: string; length: number }[];
  issues: TagIssue[];
  /** 13'ten az etiket kullanılıyorsa bilgilendirme (hata değil). */
  unusedSlots: number;
  tooMany: boolean;
  /** Bir kelimenin 3+ etikette tekrarlanması (keyword stuffing işareti). */
  overusedWords: string[];
}

/** Ürünün kendi adı (wallpaper, figure…) etiketlerde tekrar etse de doldurma sayılmaz. */
const PRODUCT_NOUNS = new Set(["wallpaper", "figure", "statue", "figurine"]);

export function normalizeTag(tag: string): string {
  return tag.trim().replace(/\s+/g, " ").toLowerCase();
}

export function validateTags(tags: string[], limits: EtsyListingLimits = DEFAULT_ETSY_LIMITS): TagValidation {
  const issues: TagIssue[] = [];
  const seen = new Set<string>();
  const lengths = tags.map((raw, index) => {
    const tag = normalizeTag(raw);
    const length = [...tag].length;
    if (length === 0) issues.push({ tag, index, problem: "EMPTY", length });
    else {
      if (length > limits.maxTagLength) issues.push({ tag, index, problem: "TOO_LONG", length });
      if (!limits.tagPattern.test(tag)) issues.push({ tag, index, problem: "INVALID_CHARS", length });
      if (seen.has(tag)) issues.push({ tag, index, problem: "DUPLICATE", length });
    }
    seen.add(tag);
    return { tag, length };
  });

  const wordCounts = new Map<string, number>();
  for (const { tag } of lengths) {
    for (const w of new Set(tag.split(" ").filter((x) => x.length > 2))) {
      wordCounts.set(w, (wordCounts.get(w) ?? 0) + 1);
    }
  }
  const overusedWords = [...wordCounts.entries()].filter(([w, c]) => c >= 3 && !PRODUCT_NOUNS.has(w)).map(([w]) => w);

  const tooMany = tags.length > limits.maxTags;
  return {
    valid: issues.length === 0 && !tooMany,
    count: tags.length,
    lengths,
    issues,
    unusedSlots: Math.max(0, limits.maxTags - tags.length),
    tooMany,
    overusedWords,
  };
}

export interface TitleValidation {
  valid: boolean;
  length: number;
  problems: string[];
}

export function validateTitle(title: string, limits: EtsyListingLimits = DEFAULT_ETSY_LIMITS): TitleValidation {
  const t = title.trim();
  const length = [...t].length;
  const problems: string[] = [];
  if (length === 0) problems.push("Başlık boş.");
  if (length > limits.maxTitleLength) problems.push(`Başlık ${limits.maxTitleLength} karakteri aşıyor (${length}).`);
  const words = t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const counts = new Map<string, number>();
  for (const w of words) if (w.length > 3) counts.set(w, (counts.get(w) ?? 0) + 1);
  const repeated = [...counts.entries()].filter(([, c]) => c >= 3).map(([w]) => w);
  if (repeated.length) problems.push(`Aşırı tekrar eden kelimeler: ${repeated.join(", ")}.`);
  if (/[A-Z]{6,}/.test(t)) problems.push("Başlıkta uzun BÜYÜK HARF dizileri var.");
  return { valid: problems.length === 0, length, problems };
}
