/**
 * Müşteri fiyat listesi: fiyatları ekip belirler, müşteri sipariş girdiğinde
 * ödeyeceği tutarı görür. Eşleştirme sırası veritabanındaki match_price_rule()
 * ile aynıdır (supabase/migrations/20261211000001_client_pricing.sql); Supabase'de
 * asıl hesap veritabanında yapılır, bu modül yerel mod ve önizleme içindir.
 * Eşleşen kural yoksa tutar null kalır ("fiyat bekleniyor"); 0 yazılmaz.
 */
import type { FigureFinish } from "./figures";

export interface ClientPriceRule {
  id: string;
  /** null = tüm müşteriler için varsayılan fiyat. */
  clientId: string | null;
  label: string;
  sku: string | null;
  keyword: string | null;
  variationKeyword: string | null;
  /** Boyuta bağlı fiyat (3D figür boyut listesi). null = boyuttan bağımsız. */
  sizeId: string | null;
  /** Yalnızca sizeId doluyken: bu bitiş için. null = her iki bitiş. */
  finish: FigureFinish | null;
  unitPrice: number;
  currency: string;
  active: boolean;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PricedFields {
  priceRuleId: string | null;
  unitPrice: number | null;
  amountDue: number | null;
}

const norm = (v: string | null | undefined) => {
  const s = (v ?? "").trim().toLowerCase();
  return s === "" ? null : s;
};

/** Sipariş satırının fiyatlamada kullanılan alanları. Boyut/bitiş yalnızca boyutlu siparişte dolu. */
export interface PricingInput {
  sku: string | null;
  itemName: string | null;
  variations: string | null;
  sizeId?: string | null;
  finish?: FigureFinish | null;
}

type MatchableRule = Pick<ClientPriceRule, "clientId" | "sku" | "keyword" | "variationKeyword" | "active"> &
  Partial<Pick<ClientPriceRule, "sizeId" | "finish">>;

export function ruleMatches(r: MatchableRule, clientId: string, o: PricingInput): boolean {
  if (!r.active || (r.clientId !== null && r.clientId !== clientId)) return false;
  const sku = norm(r.sku);
  const kw = norm(r.keyword);
  const vkw = norm(r.variationKeyword);
  const sizeId = r.sizeId ?? null;
  const main =
    sku !== null ? norm(o.sku) === sku : kw !== null ? (o.itemName ?? "").toLowerCase().includes(kw) : sizeId !== null;
  if (!main) return false;
  if (sizeId !== null && sizeId !== (o.sizeId ?? null)) return false;
  if ((r.finish ?? null) !== null && r.finish !== (o.finish ?? null)) return false;
  return vkw === null || (o.variations ?? "").toLowerCase().includes(vkw);
}

/**
 * En özel kural: müşteriye özel > varsayılan, SKU > kelime > yalnız boyut, boyutlu > boyutsuz,
 * bitişli > bitişsiz, varyasyonlu > değil, uzun kelime > kısa, eski > yeni.
 */
export function matchPriceRule<R extends ClientPriceRule>(rules: R[], clientId: string, o: PricingInput): R | null {
  const score = (r: R): number[] => [
    r.clientId !== null ? 1 : 0,
    norm(r.sku) !== null ? 1 : 0,
    norm(r.keyword) !== null ? 1 : 0,
    r.sizeId ? 1 : 0,
    r.finish ? 1 : 0,
    norm(r.variationKeyword) !== null ? 1 : 0,
    (r.keyword ?? "").trim().length,
  ];
  const candidates = rules.filter((r) => ruleMatches(r, clientId, o));
  candidates.sort((a, b) => {
    const sa = score(a);
    const sb = score(b);
    for (let i = 0; i < sa.length; i++) if (sa[i] !== sb[i]) return sb[i] - sa[i];
    return a.createdAt.localeCompare(b.createdAt);
  });
  return candidates[0] ?? null;
}

export function priceFor(rule: Pick<ClientPriceRule, "id" | "unitPrice"> | null, quantity: number | null): PricedFields {
  if (!rule) return { priceRuleId: null, unitPrice: null, amountDue: null };
  return { priceRuleId: rule.id, unitPrice: rule.unitPrice, amountDue: Math.round(rule.unitPrice * (quantity ?? 1) * 100) / 100 };
}

/** Sipariş satırını fiyatlandırır. `chosenRuleId` geçerliyse (portalda listeden seçim) o kullanılır. */
export function priceOrder(
  rules: ClientPriceRule[],
  clientId: string,
  o: PricingInput & { quantity: number | null },
  chosenRuleId?: string | null,
): PricedFields {
  const chosen = chosenRuleId
    ? rules.find(
        (r) =>
          r.id === chosenRuleId &&
          r.active &&
          (r.clientId === null || r.clientId === clientId) &&
          (!r.sizeId || r.sizeId === (o.sizeId ?? null)) &&
          (!r.finish || r.finish === (o.finish ?? null)),
      )
    : undefined;
  return priceFor(chosen ?? matchPriceRule(rules, clientId, o), o.quantity);
}

/** Müşterinin gördüğü fiyat listesi: müşteriye özel kural aynı etiketli (ya da aynı boyut+bitişli) varsayılanı gizler. */
export function effectiveRulesFor<R extends ClientPriceRule>(rules: R[], clientId: string): R[] {
  const own = rules.filter((r) => r.active && r.clientId === clientId);
  const ownLabels = new Set(own.map((r) => r.label.trim().toLowerCase()));
  const ownSizes = new Set(own.filter(isSizeOnlyRule).map(sizeKey));
  const defaults = rules.filter(
    (r) => r.active && r.clientId === null && !ownLabels.has(r.label.trim().toLowerCase()) && !(isSizeOnlyRule(r) && ownSizes.has(sizeKey(r))),
  );
  return [...own, ...defaults].sort((a, b) => a.label.localeCompare(b.label, "tr"));
}

/** Yalnızca boyuta (ve bitişe) bağlı kural: SKU/kelime yok. Boyut listesinin "müşteri fiyatı" budur. */
export const isSizeOnlyRule = (r: Pick<ClientPriceRule, "sku" | "keyword" | "sizeId">) => !!r.sizeId && norm(r.sku) === null && norm(r.keyword) === null;
const sizeKey = (r: Pick<ClientPriceRule, "sizeId" | "finish">) => `${r.sizeId}:${r.finish ?? "*"}`;

/**
 * Bir boyut + bitiş için müşterinin ödeyeceği birim fiyat (boyut listesinden; ürün adına özel kurallar hariç).
 * Sipariş formunda canlı gösterim içindir; kesin tutarı veritabanı hesaplar.
 */
export function sizePriceFor<R extends ClientPriceRule>(rules: R[], clientId: string, sizeId: string, finish: FigureFinish): R | null {
  return matchPriceRule(rules.filter(isSizeOnlyRule), clientId, { sku: null, itemName: null, variations: null, sizeId, finish });
}

export interface DueSummary {
  /** İptaller hariç, fiyatı belli satırların toplamı; hiç fiyatlı satır yoksa null. */
  total: number | null;
  pricedLines: number;
  unpricedLines: number;
}

export function dueSummary(orders: { amountDue: number | null; status: string }[]): DueSummary {
  let total: number | null = null;
  let priced = 0;
  let unpriced = 0;
  for (const o of orders) {
    if (o.status === "CANCELLED") continue;
    if (o.amountDue === null) unpriced++;
    else {
      priced++;
      total = Math.round(((total ?? 0) + o.amountDue) * 100) / 100;
    }
  }
  return { total, pricedLines: priced, unpricedLines: unpriced };
}

/** Bir boy × bitişin varsayılan fiyat kuralı; birden fazlaysa etkin olan. */
export function pickSizeRule(rules: ClientPriceRule[], sizeId: string, finish: FigureFinish): ClientPriceRule | null {
  return rules.filter((r) => isSizeOnlyRule(r) && r.sizeId === sizeId && r.finish === finish).sort((a, b) => Number(b.active) - Number(a.active))[0] ?? null;
}
