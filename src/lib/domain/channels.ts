/**
 * Satış kanalları. Bir ürün tek kez hazırlanır, birden çok kanala gider. Her ürün türü
 * (figür, duvar kâğıdı, serbest ürün) önce ortak `ChannelProduct` biçimine çevrilir;
 * Shopify CSV'si, Shopify API taslağı ve kanal kârlılığı yalnızca bu biçimden üretilir.
 */
import { toCsv } from "@/lib/csv";
import { computeContribution } from "./pricing";
import type { FeeSchedule } from "./types";

export const CHANNEL_KINDS = ["ETSY", "SHOPIFY", "OTHER"] as const;
export type ChannelKind = (typeof CHANNEL_KINDS)[number];
export const CHANNEL_KIND_LABELS: Record<ChannelKind, string> = { ETSY: "Etsy", SHOPIFY: "Shopify", OTHER: "Diğer (Amazon, eBay, kendi siteniz…)" };

export interface SalesChannel {
  id: string;
  kind: ChannelKind;
  name: string;
  url: string | null;
  /** Ürün fiyatına uygulanan fark, yüzde (−10 = %10 ucuz). */
  priceAdjustmentPct: number;
  /** Etsy dışı kanalların ücretleri, oran 0–1. null = girilmedi (kâr hesaplanmaz). */
  commissionPct: number | null;
  paymentPct: number | null;
  paymentFixed: number | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export const CHANNEL_STATES = ["PREPARING", "SENT_DRAFT", "LIVE", "PAUSED"] as const;
export type ChannelState = (typeof CHANNEL_STATES)[number];
export const CHANNEL_STATE_LABELS: Record<ChannelState, string> = {
  PREPARING: "Hazırlanıyor",
  SENT_DRAFT: "Taslak gönderildi",
  LIVE: "Yayında (teyitli)",
  PAUSED: "Durduruldu",
};
export const CHANNEL_STATE_TONES: Record<ChannelState, "neutral" | "teal" | "green" | "amber"> = { PREPARING: "neutral", SENT_DRAFT: "teal", LIVE: "green", PAUSED: "amber" };

export interface ChannelListing {
  id: string;
  productId: string;
  channelId: string;
  state: ChannelState;
  /** Kanaldaki kimlik (Shopify: gid://shopify/Product/…; Etsy: listing ID). */
  externalId: string | null;
  externalUrl: string | null;
  lastSentAt: string | null;
  confirmedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ChannelVariant {
  /** options ile aynı sırada seçenek değerleri. */
  values: string[];
  /** Ürünün normal fiyatı (kanal farkı uygulanmamış). */
  price: number | null;
  unitCost: number | null;
  shippingCost: number | null;
  shippingCharged: number | null;
}

export interface ChannelProduct {
  sku: string;
  title: string;
  /** Uzun arama başlığı (Shopify SEO title). */
  seoTitle: string;
  description: string;
  tags: string[];
  productType: string;
  vendor: string;
  options: string[];
  variants: ChannelVariant[];
  /** Kanala göndermeyi engelleyen sorunlar. */
  problems: string[];
  /** Yalnızca Etsy'de uygulanan indirim (0–1). */
  etsyDiscount: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export const channelPrice = (price: number | null, c: Pick<SalesChannel, "priceAdjustmentPct">) => (price === null ? null : r2(price * (1 + c.priceAdjustmentPct / 100)));

/** Etsy başlığı arama ifadeleriyle uzundur; mağaza vitrininde ilk bölüm yeterlidir. */
export const shortTitle = (title: string) => title.split(/\s*[,|]\s*/)[0].trim();

export function productProblems(p: Omit<ChannelProduct, "problems">): string[] {
  const out: string[] = [];
  if (!p.title.trim()) out.push("Başlık yok.");
  if (!p.description.trim()) out.push("Açıklama yok.");
  if (p.variants.length === 0) out.push("Aktif varyasyon yok.");
  const noPrice = p.variants.filter((v) => !v.price).length;
  if (noPrice) out.push(`${noPrice} varyasyonun fiyatı yok.`);
  if (p.variants.some((v) => v.values.length !== p.options.length || v.values.some((x) => !x.trim()))) out.push("Bazı varyasyonların seçenek değeri eksik.");
  const keys = p.variants.map((v) => v.values.map((x) => x.trim().toLowerCase()).join("|"));
  if (new Set(keys).size !== keys.length) out.push("Aynı seçeneklere sahip birden çok varyasyon var.");
  return out;
}

// ───────────────────────────── Kanal kârlılığı ─────────────────────────────

/** Kanalın ücret tablosu. Etsy mağazanın tablosunu kullanır; diğerlerinde ücret girilmediyse null. */
export function channelFees(c: SalesChannel, etsyFees: FeeSchedule): FeeSchedule | null {
  if (c.kind === "ETSY") return etsyFees;
  if (c.commissionPct === null || c.paymentPct === null || c.paymentFixed === null) return null;
  return {
    ...etsyFees,
    id: c.id,
    name: c.name,
    listingFee: 0,
    transactionFeePct: c.commissionPct,
    paymentProcessingPct: c.paymentPct,
    paymentProcessingFixed: c.paymentFixed,
    regulatoryFeePct: 0,
    currencyConversionPct: 0,
    offsiteAdsPct: 0,
    offsiteAdsCap: null,
    verification: "UNVERIFIED",
    source: null,
    verifiedAt: null,
  };
}

export interface ChannelProfitRow {
  label: string;
  price: number | null;
  /** Alıcının ödediği (Etsy indirimi uygulanmış). */
  paid: number | null;
  profit: number | null;
  marginPct: number | null;
  /** Kâr neden hesaplanamadı. */
  missing: string | null;
}

export function channelProfit(p: ChannelProduct, c: SalesChannel, etsyFees: FeeSchedule): ChannelProfitRow[] {
  const fees = channelFees(c, etsyFees);
  const discountPct = c.kind === "ETSY" ? p.etsyDiscount : 0;
  return p.variants.map((v) => {
    const label = v.values.join(" · ") || "Tek seçenek";
    const price = channelPrice(v.price, c);
    const paid = price === null ? null : r2(price * (1 - discountPct));
    const missing =
      price === null ? "Fiyat yok" : v.unitCost === null || v.shippingCost === null || v.shippingCharged === null ? "Maliyet eksik" : !fees ? "Kanal ücretleri girilmedi" : null;
    if (missing) return { label, price, paid, profit: null, marginPct: null, missing };
    const b = computeContribution({ price: price!, productionCost: v.unitCost!, shippingCost: v.shippingCost!, shippingCharged: v.shippingCharged!, discountPct }, fees!);
    return { label, price, paid, profit: b.contributionProfit, marginPct: b.contributionMarginPct, missing: null };
  });
}

// ───────────────────────────── Shopify ─────────────────────────────

const slug = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** SKU içerdiği için mağazadaki başka bir ürünle çakışmaz; tekrar gönderimde aynı ürün bulunur. */
export const shopifyHandle = (p: Pick<ChannelProduct, "title" | "sku">) => [slug(p.title).slice(0, 80).replace(/-$/, ""), slug(p.sku)].filter(Boolean).join("-");

/** Seçeneklerden okunur, ürün içinde benzersiz SKU'lar (ör. MD-0001-6-IN-PAINTED). */
export function variantSkus(p: Pick<ChannelProduct, "sku" | "variants">): string[] {
  const seen = new Map<string, number>();
  return p.variants.map((v) => {
    const base = [p.sku, slug(v.values.join(" ")).toUpperCase().slice(0, 40).replace(/-$/, "")].filter(Boolean).join("-");
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}-${n}`;
  });
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Düz metin açıklama → güvenli HTML (paragraf, madde listesi). */
export function descriptionHtml(text: string): string {
  const out: string[] = [];
  for (const block of text.trim().split(/\n\s*\n/)) {
    let bullets: string[] = [];
    let lines: string[] = [];
    const flushB = () => {
      if (bullets.length) out.push(`<ul>${bullets.map((b) => `<li>${b}</li>`).join("")}</ul>`);
      bullets = [];
    };
    const flushL = () => {
      if (lines.length) out.push(`<p>${lines.join("<br>")}</p>`);
      lines = [];
    };
    for (const raw of block.split("\n")) {
      const line = raw.trim();
      if (!line) continue;
      const m = /^[•*-]\s+(.*)$/.exec(line);
      if (m) {
        flushL();
        bullets.push(escapeHtml(m[1]));
      } else {
        flushB();
        lines.push(escapeHtml(line));
      }
    }
    flushL();
    flushB();
  }
  return out.join("\n");
}

const cut = (s: string, max: number) => ([...s].length <= max ? s : [...s].slice(0, max).join("").replace(/\s+\S*$/, ""));

/**
 * Shopify ürün CSV'si (help.shopify.com CSV sütunları, 2026-12-21'de okundu). Status her zaman
 * draft. Görseller dahil değildir: Shopify herkese açık bağlantı ister, dosyalarımız özeldir.
 */
export function shopifyCsv(p: ChannelProduct, c: SalesChannel): string {
  const names = [0, 1, 2].map((i) => p.options[i] ?? "");
  const single = p.options.length === 0;
  const skus = variantSkus(p);
  const header = [
    "Title", "URL handle", "Description", "Vendor", "Type", "Tags", "Published on online store", "Status", "SKU",
    "Option1 name", "Option1 value", "Option2 name", "Option2 value", "Option3 name", "Option3 value",
    "Price", "Cost per item", "Charge tax", "Continue selling when out of stock", "Requires shipping", "Fulfillment service", "SEO title",
  ];
  const rows = p.variants.map((v, i) => {
    const first = i === 0;
    const opt = [0, 1, 2].flatMap((k) => (single && k === 0 ? ["Title", "Default Title"] : [first ? names[k] : "", v.values[k] ?? ""]));
    return [
      // Shopify Title ve handle'ı her varyasyon satırında ister; ürün alanları yalnızca ilk satırda.
      p.title, shopifyHandle(p), ...(first ? [descriptionHtml(p.description), p.vendor, p.productType, p.tags.join(", "), "false", "draft"] : ["", "", "", "", "", ""]),
      skus[i], ...opt,
      channelPrice(v.price, c)?.toFixed(2) ?? "", v.unitCost?.toFixed(2) ?? "", "true", "deny", "true", "manual", first ? cut(p.seoTitle, 70) : "",
    ];
  });
  return toCsv([header, ...rows]);
}

/**
 * productSet girdisi. İlk gönderimde durum DRAFT'tır; güncellemede `status` hiç gönderilmez,
 * böylece Shopify'da yayına alınmış ürün taslağa düşmez.
 */
export function shopifyProductInput(p: ChannelProduct, c: SalesChannel, existingId: string | null) {
  const single = p.options.length === 0;
  const skus = variantSkus(p);
  const options = single ? ["Title"] : p.options;
  const valuesOf = (v: ChannelVariant) => (single ? ["Default Title"] : v.values);
  const handle = shopifyHandle(p);
  return {
    identifier: existingId ? { id: existingId } : { handle },
    input: {
      title: p.title,
      ...(existingId ? {} : { handle, status: "DRAFT" }),
      descriptionHtml: descriptionHtml(p.description),
      vendor: p.vendor,
      productType: p.productType,
      tags: p.tags,
      seo: { title: cut(p.seoTitle, 70) },
      productOptions: options.map((name, i) => ({ name, position: i + 1, values: [...new Set(p.variants.map((v) => valuesOf(v)[i]))].map((x) => ({ name: x })) })),
      variants: p.variants.map((v, i) => ({
        optionValues: options.map((optionName, k) => ({ optionName, name: valuesOf(v)[k] })),
        price: channelPrice(v.price, c)!.toFixed(2),
        sku: skus[i],
        // Sipariş üzerine üretim: stok takibi kapalı başlar; güncellemede satıcının seçimine dokunulmaz.
        ...(existingId && v.unitCost === null
          ? {}
          : { inventoryItem: { ...(existingId ? {} : { tracked: false }), ...(v.unitCost === null ? {} : { cost: v.unitCost.toFixed(2) }) } }),
      })),
    },
  };
}

/** Etsy ilan bağlantısından listing ID. */
export const etsyListingIdFromUrl = (url: string) => /^https?:\/\/(?:[\w-]+\.)?etsy\.com\/(?:[\w-]+\/)*listing\/(\d+)/i.exec(url)?.[1] ?? null;
