/**
 * Serbest ürün çeşitleri: figür ve duvar kâğıdı dışındaki her ürün (tişört, kupa, 3D baskı
 * lamba…). Çeşit, müşterinin seçeceği en fazla 3 seçeneği (ör. Color × Size) belirler;
 * maliyet ve fiyat her seçenek birleşimi için ayrı tutulur. Eksik maliyet null kalır.
 */
import { validateTags, validateTitle } from "./etsy-validation";
import { findUnverifiedClaims, type ReadinessResult } from "./readiness";

export const MAX_OPTIONS = 3;

export interface ProductCategory {
  id: string;
  /** Panelde görünen Türkçe ad. */
  name: string;
  /** Müşteriye görünen İngilizce ürün türü (Shopify "Type"). */
  nameEn: string;
  /** Seçenek adları, İngilizce (müşteri görür). */
  optionNames: string[];
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GeneralSpec {
  id: string;
  productId: string;
  categoryId: string;
  title: string | null;
  description: string | null;
  tags: string[];
  materials: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GeneralVariant {
  id: string;
  productId: string;
  /** Kullanılmayan seçenek boş metindir (benzersizlik kuralı null'da çalışmaz). */
  option1: string;
  option2: string;
  option3: string;
  unitCost: number | null;
  shippingCost: number | null;
  shippingCharged: number | null;
  price: number | null;
  currency: string;
  costSource: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryTemplate {
  key: string;
  group: "3D baskı" | "Baskılı ürün" | "El yapımı";
  name: string;
  nameEn: string;
  optionNames: string[];
}

/** Tek tıkla eklenen hazır çeşitler. Yalnızca ad ve seçenek adı taşır; maliyet uydurulmaz. */
export const CATEGORY_TEMPLATES: CategoryTemplate[] = [
  { key: "lamp", group: "3D baskı", name: "3D baskı lamba", nameEn: "3D Printed Lamp", optionNames: ["Size", "Color"] },
  { key: "bust", group: "3D baskı", name: "Büst", nameEn: "3D Printed Bust", optionNames: ["Size", "Finish"] },
  { key: "diorama", group: "3D baskı", name: "Diorama", nameEn: "3D Printed Diorama", optionNames: ["Size", "Finish"] },
  { key: "keychain", group: "3D baskı", name: "Anahtarlık", nameEn: "3D Printed Keychain", optionNames: ["Color"] },
  { key: "planter", group: "3D baskı", name: "Saksı", nameEn: "3D Printed Planter", optionNames: ["Size", "Color"] },
  { key: "cosplay", group: "3D baskı", name: "Cosplay aksesuarı", nameEn: "Cosplay Prop", optionNames: ["Size", "Finish"] },
  { key: "tshirt", group: "Baskılı ürün", name: "Tişört", nameEn: "T-Shirt", optionNames: ["Color", "Size"] },
  { key: "hoodie", group: "Baskılı ürün", name: "Kapüşonlu", nameEn: "Hoodie", optionNames: ["Color", "Size"] },
  { key: "mug", group: "Baskılı ürün", name: "Kupa", nameEn: "Mug", optionNames: ["Size"] },
  { key: "poster", group: "Baskılı ürün", name: "Poster", nameEn: "Poster", optionNames: ["Size"] },
  { key: "canvas", group: "Baskılı ürün", name: "Kanvas tablo", nameEn: "Canvas Print", optionNames: ["Size", "Frame"] },
  { key: "sticker", group: "Baskılı ürün", name: "Sticker", nameEn: "Sticker", optionNames: ["Size"] },
  { key: "candle", group: "El yapımı", name: "Mum", nameEn: "Candle", optionNames: ["Scent", "Size"] },
  { key: "jewelry", group: "El yapımı", name: "Takı", nameEn: "Jewelry", optionNames: ["Material", "Size"] },
];

export const variantOptions = (v: Pick<GeneralVariant, "option1" | "option2" | "option3">) => [v.option1, v.option2, v.option3];

export const variantLabel = (v: Pick<GeneralVariant, "option1" | "option2" | "option3">) => variantOptions(v).filter(Boolean).join(" · ") || "Tek seçenek";

/** Çeşidin seçenekleriyle varyasyon değerlerinin uyumu. Sorun yoksa null. */
export function optionProblem(optionNames: string[], values: string[]): string | null {
  for (let i = 0; i < MAX_OPTIONS; i++) {
    if (optionNames[i] && !values[i]) return `“${optionNames[i]}” değeri gerekli.`;
    if (!optionNames[i] && values[i]) return "Bu çeşitte olmayan bir seçenek girildi.";
  }
  return null;
}

/** "S, M, L" × "Black, White" → tüm birleşimler. */
export function combineOptions(lists: string[][]): string[][] {
  return lists.reduce<string[][]>((acc, l) => acc.flatMap((a) => l.map((x) => [...a, x])), [[]]);
}

/** Müşteri metnindeki sorunlar (başlık, etiket, doğrulanmamış iddia). */
export function generalTextProblems(spec: Pick<GeneralSpec, "title" | "description" | "tags">): string[] {
  const out: string[] = [];
  if (!spec.title) out.push("Başlık (EN) girilmedi.");
  else out.push(...validateTitle(spec.title).problems);
  if (!spec.description) out.push("Açıklama (EN) girilmedi.");
  const tv = validateTags(spec.tags);
  if (tv.issues.length) out.push(`Etiket sorunları: ${tv.issues.map((i) => `${i.tag} (${i.problem})`).join(", ")}`);
  if (tv.tooMany) out.push("En fazla 13 etiket.");
  const claims = findUnverifiedClaims(`${spec.title ?? ""}\n${spec.description ?? ""}\n${spec.tags.join("\n")}`, []);
  if (claims.length) out.push(`Doğrulanmamış iddialar: ${claims.join(", ")}`);
  return out;
}

/** READY_TO_PUBLISH geçişi için serbest ürün kontrolleri. */
export function checkGeneralReadiness(spec: GeneralSpec | null, variants: GeneralVariant[]): ReadinessResult {
  const active = variants.filter((v) => v.active);
  const text = spec ? generalTextProblems(spec) : ["Ürün bilgisi girilmedi."];
  const incomplete = active.filter((v) => v.price === null || v.unitCost === null || v.shippingCost === null).map(variantLabel);
  const checks = [
    { key: "text", label: "Başlık, açıklama ve etiketler uygun", passed: text.length === 0, detail: text.join(" ") || undefined },
    { key: "variants", label: "En az bir aktif varyasyon", passed: active.length > 0 },
    {
      key: "pricing",
      label: "Her varyasyonun fiyatı ve maliyeti girildi",
      passed: active.length > 0 && incomplete.length === 0,
      detail: incomplete.length ? `Eksik: ${incomplete.join(", ")}` : undefined,
    },
  ];
  return { ready: checks.every((c) => c.passed), checks };
}
