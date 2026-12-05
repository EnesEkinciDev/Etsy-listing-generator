/**
 * Müşteri fiyat listesi: fiyatları ekip belirler, müşteri sipariş girdiğinde
 * ödeyeceği tutarı görür. Eşleştirme sırası veritabanındaki match_price_rule()
 * ile aynıdır (supabase/migrations/20261211000001_client_pricing.sql); Supabase'de
 * asıl hesap veritabanında yapılır, bu modül yerel mod ve önizleme içindir.
 * Eşleşen kural yoksa tutar null kalır ("fiyat bekleniyor"); 0 yazılmaz.
 */

export interface ClientPriceRule {
  id: string;
  /** null = tüm müşteriler için varsayılan fiyat. */
  clientId: string | null;
  label: string;
  sku: string | null;
  keyword: string | null;
  variationKeyword: string | null;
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

export function ruleMatches(
  r: Pick<ClientPriceRule, "clientId" | "sku" | "keyword" | "variationKeyword" | "active">,
  clientId: string,
  o: { sku: string | null; itemName: string | null; variations: string | null },
): boolean {
  if (!r.active || (r.clientId !== null && r.clientId !== clientId)) return false;
  const sku = norm(r.sku);
  const kw = norm(r.keyword);
  const vkw = norm(r.variationKeyword);
  const main = sku !== null ? norm(o.sku) === sku : kw !== null && (o.itemName ?? "").toLowerCase().includes(kw);
  if (!main) return false;
  return vkw === null || (o.variations ?? "").toLowerCase().includes(vkw);
}

/** En özel kural: müşteriye özel > varsayılan, SKU > kelime, varyasyonlu > değil, uzun kelime > kısa, eski > yeni. */
export function matchPriceRule<R extends ClientPriceRule>(
  rules: R[],
  clientId: string,
  o: { sku: string | null; itemName: string | null; variations: string | null },
): R | null {
  const score = (r: R): [number, number, number, number] => [
    r.clientId !== null ? 1 : 0,
    norm(r.sku) !== null ? 1 : 0,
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
  o: { sku: string | null; itemName: string | null; variations: string | null; quantity: number | null },
  chosenRuleId?: string | null,
): PricedFields {
  const chosen = chosenRuleId ? rules.find((r) => r.id === chosenRuleId && r.active && (r.clientId === null || r.clientId === clientId)) : undefined;
  return priceFor(chosen ?? matchPriceRule(rules, clientId, o), o.quantity);
}

/** Müşterinin gördüğü fiyat listesi: müşteriye özel kural aynı etiketli varsayılanı gizler. */
export function effectiveRulesFor<R extends ClientPriceRule>(rules: R[], clientId: string): R[] {
  const own = rules.filter((r) => r.active && r.clientId === clientId);
  const ownLabels = new Set(own.map((r) => r.label.trim().toLowerCase()));
  const defaults = rules.filter((r) => r.active && r.clientId === null && !ownLabels.has(r.label.trim().toLowerCase()));
  return [...own, ...defaults].sort((a, b) => a.label.localeCompare(b.label, "tr"));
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
