import { Field, Input, Select, Textarea } from "@/components/ui";
import type { Competitor, CompetitorListing, Keyword, MarketEvidence, Opportunity, PinterestTrend } from "@/lib/domain/research";
import { OPPORTUNITY_STATUS_LABELS, OPPORTUNITY_STATUSES } from "@/lib/domain/research";
import { PRODUCT_TYPE_LABELS, type ProductType } from "@/lib/domain/types";

export interface EvidenceOptions {
  evidence: MarketEvidence[];
  keywords: Keyword[];
  trends: PinterestTrend[];
  listings: CompetitorListing[];
  competitors: Competitor[];
}

function CheckList({ name, title, items, selected }: { name: string; title: string; items: { id: string; label: string }[]; selected: Set<string> }) {
  return (
    <fieldset className="rounded-md border border-line p-3">
      <legend className="px-1 text-xs font-medium uppercase tracking-wide text-muted">
        {title} ({items.length})
      </legend>
      {items.length === 0 ? (
        <p className="text-xs text-muted">Kayıt yok — Pazar araştırması bölümünden ekleyin.</p>
      ) : (
        <div className="max-h-48 space-y-1 overflow-y-auto text-sm">
          {items.map((i) => (
            <label key={i.id} className="flex items-start gap-2">
              <input type="checkbox" name={name} value={i.id} defaultChecked={selected.has(i.id)} className="mt-1" />
              <span>{i.label}</span>
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );
}

export function OpportunityFields({ o, options, productTypes }: { o?: Opportunity; options: EvidenceOptions; productTypes: ProductType[] }) {
  const sel = new Set([...(o?.marketEvidence.map((e) => e.id) ?? []), ...(o?.competitorRefs ?? [])]);
  const shop = new Map(options.competitors.map((c) => [c.id, c.shopName]));
  const text = (k: keyof Opportunity) => (typeof o?.[k] === "string" ? (o[k] as string) : "");
  const join = (xs?: string[]) => (xs ?? []).join(", ");
  return (
    <>
      <div className="md:col-span-2">
        <Field label="Ürün konsepti" htmlFor="o-concept" hint="Doğrudan üretime dönüşebilecek kadar somut yazın.">
          <Input id="o-concept" name="concept" required defaultValue={o?.concept} placeholder="Moody dark peony seamless wallpaper for bedrooms" />
        </Field>
      </div>
      <Field label="Ürün tipi" htmlFor="o-type">
        <Select id="o-type" name="productType" defaultValue={o?.productType ?? ""}>
          <option value="">— Seçilmedi —</option>
          {productTypes.filter((t) => t !== "SAMPLE").map((t) => (
            <option key={t} value={t}>
              {PRODUCT_TYPE_LABELS[t]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Durum" htmlFor="o-status">
        <Select id="o-status" name="status" defaultValue={o?.status ?? "OPEN"} disabled={o?.status === "CONVERTED"}>
          {OPPORTUNITY_STATUSES.filter((s) => s !== "CONVERTED" || o?.status === "CONVERTED").map((s) => (
            <option key={s} value={s}>
              {OPPORTUNITY_STATUS_LABELS[s]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Hedef müşteri" htmlFor="o-cust">
        <Input id="o-cust" name="targetCustomer" defaultValue={text("targetCustomer")} />
      </Field>
      <Field label="Hedef oda" htmlFor="o-room">
        <Input id="o-room" name="targetRoom" defaultValue={text("targetRoom")} placeholder="Bedroom" />
      </Field>
      <Field label="Birincil keyword" htmlFor="o-pk">
        <Input id="o-pk" name="primaryKeyword" defaultValue={text("primaryKeyword")} />
      </Field>
      <Field label="İkincil keyword'ler (virgülle)" htmlFor="o-sk">
        <Input id="o-sk" name="secondaryKeywords" defaultValue={join(o?.secondaryKeywords)} />
      </Field>
      <Field label="Talep göstergeleri" htmlFor="o-dem" hint="Bağlı kanıtlara atıfla özetleyin.">
        <Textarea id="o-dem" name="demandSummary" rows={3} defaultValue={o?.demandIndicators.summary ?? ""} />
      </Field>
      <Field label="Rekabet göstergeleri" htmlFor="o-comp">
        <Textarea id="o-comp" name="competitionSummary" rows={3} defaultValue={o?.competitionIndicators.summary ?? ""} />
      </Field>
      <Field label="Önerilen palet (ad #HEX, virgülle)" htmlFor="o-pal">
        <Input id="o-pal" name="recommendedPalette" defaultValue={join(o?.recommendedPalette)} placeholder="Ink Black #1E1D1B, Dusty Rose #C9A3A0" />
      </Field>
      <Field label="Ana motifler (İngilizce, virgülle)" htmlFor="o-mot">
        <Input id="o-mot" name="mainMotifs" defaultValue={join(o?.mainMotifs)} placeholder="peonies, trailing ivy, small moths" />
      </Field>
      <Field label="Farklılaşma stratejisi" htmlFor="o-diff">
        <Textarea id="o-diff" name="differentiationStrategy" rows={2} defaultValue={text("differentiationStrategy")} />
      </Field>
      <Field label="Fiyat fırsatı" htmlFor="o-price">
        <Textarea id="o-price" name="pricingOpportunity" rows={2} defaultValue={text("pricingOpportunity")} />
      </Field>
      <Field label="Üretim gereksinimleri" htmlFor="o-prod">
        <Textarea id="o-prod" name="productionRequirements" rows={2} defaultValue={text("productionRequirements")} />
      </Field>
      <Field label="Riskler (virgülle)" htmlFor="o-risk">
        <Textarea id="o-risk" name="riskFactors" rows={2} defaultValue={join(o?.riskFactors)} />
      </Field>
      <div className="md:col-span-2">
        <Field label="Önerilen sonraki adım" htmlFor="o-next">
          <Input id="o-next" name="recommendedNextAction" defaultValue={text("recommendedNextAction")} />
        </Field>
      </div>
      <div className="grid gap-3 md:col-span-2 md:grid-cols-2">
        <CheckList
          name="evidenceIds"
          title="Pazar kanıtları"
          selected={sel}
          items={options.evidence.map((e) => ({
            id: e.id,
            label: `${e.keyword ?? e.category ?? "—"} · ${e.metricName}: ${e.metricValue ?? e.metricText}${e.isEstimate ? " (tahmin)" : ""}`,
          }))}
        />
        <CheckList name="keywordIds" title="Anahtar kelimeler" selected={sel} items={options.keywords.map((k) => ({ id: k.id, label: k.phrase }))} />
        <CheckList
          name="listingIds"
          title="Rakip ilanları"
          selected={sel}
          items={options.listings.map((l) => ({ id: l.id, label: `${(l.competitorId && shop.get(l.competitorId)) || "?"} · ${l.title ?? l.etsyListingId ?? l.id.slice(0, 8)}` }))}
        />
        <CheckList name="pinterestIds" title="Pinterest trendleri" selected={sel} items={options.trends.map((t) => ({ id: t.id, label: `${t.term}${t.growthPct !== null ? ` (+%${t.growthPct})` : ""}` }))} />
        <CheckList name="competitorRefs" title="Referans rakipler" selected={sel} items={options.competitors.map((c) => ({ id: c.id, label: c.shopName }))} />
      </div>
    </>
  );
}
