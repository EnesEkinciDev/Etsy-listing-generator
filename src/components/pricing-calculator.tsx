"use client";
import { useActionState } from "react";
import { calculatePriceAction, type PricingState } from "@/app/actions/pricing";
import { Badge, Button, Card, CardHeader, Field, Input } from "@/components/ui";

const usd = (n: number | null | undefined) => (n === null || n === undefined ? "—" : n.toLocaleString("en-US", { style: "currency", currency: "USD" }));

export function PricingCalculator() {
  const [state, action, pending] = useActionState<PricingState, FormData>(calculatePriceAction, {});
  const r = state.result;
  const b = r?.breakdownAtCurrentPrice;
  const dv = (name: string, fallback = "") => state.values?.[name] ?? fallback;
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card>
        <CardHeader title="Girdiler" description="Tüm tutarlar USD. Boş fiyatla yalnızca öneri hesaplanır." />
        <form key={state.nonce ?? 0} action={action} className="grid gap-4 p-5 md:grid-cols-2">
          <Field label="Müşteri fiyatı" htmlFor="price">
            <Input id="price" name="price" type="number" step="0.01" min="0" defaultValue={dv("price", "")} />
          </Field>
          <Field label="Rakip medyan fiyatı (ops.)" htmlFor="competitorMedianPrice" hint="Aynı ürün tipi ve ölçüde; numune ile karıştırmayın.">
            <Input id="competitorMedianPrice" name="competitorMedianPrice" type="number" step="0.01" min="0" defaultValue={dv("competitorMedianPrice", "")} />
          </Field>
          <Field label="Üretim maliyeti" htmlFor="productionCost">
            <Input id="productionCost" name="productionCost" type="number" step="0.01" min="0" required defaultValue={dv("productionCost", "")} />
          </Field>
          <Field label="Kargo maliyeti" htmlFor="shippingCost">
            <Input id="shippingCost" name="shippingCost" type="number" step="0.01" min="0" required defaultValue={dv("shippingCost", "")} />
          </Field>
          <Field label="Müşteriden alınan kargo" htmlFor="shippingCharged">
            <Input id="shippingCharged" name="shippingCharged" type="number" step="0.01" min="0" defaultValue={dv("shippingCharged", "0")} />
          </Field>
          <Field label="İndirim %" htmlFor="discountPct">
            <Input id="discountPct" name="discountPct" type="number" step="1" min="0" max="90" defaultValue={dv("discountPct", "0")} />
          </Field>
          <Field label="Sipariş başına Etsy Ads" htmlFor="etsyAdsCostPerOrder">
            <Input id="etsyAdsCostPerOrder" name="etsyAdsCostPerOrder" type="number" step="0.01" min="0" defaultValue={dv("etsyAdsCostPerOrder", "0")} />
          </Field>
          <Field label="Diğer değişken maliyet" htmlFor="otherCosts">
            <Input id="otherCosts" name="otherCosts" type="number" step="0.01" min="0" defaultValue={dv("otherCosts", "0")} />
          </Field>
          <Field label="Alıcı satış vergisi % (ops.)" htmlFor="buyerSalesTaxPct" hint="ABD ortalaması için tahmini oran; Etsy vergiyi kendisi tahsil eder, işlem ücreti vergi dahil tutardan alınır.">
            <Input id="buyerSalesTaxPct" name="buyerSalesTaxPct" type="number" step="0.01" min="0" max="50" defaultValue={dv("buyerSalesTaxPct", "")} />
          </Field>
          <div />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="offsiteAdsApplies" defaultChecked={dv("offsiteAdsApplies") === "on"} /> Offsite Ads kaynaklı satış
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="currencyConversionApplies" defaultChecked={dv("currencyConversionApplies") === "on"} /> Döviz dönüşümü uygulanır
          </label>
          <div className="md:col-span-2">
            <Button type="submit" disabled={pending}>
              Hesapla
            </Button>
            {state.error && <p className="mt-2 text-sm text-burgundy">{state.error}</p>}
          </div>
        </form>
      </Card>
      <Card>
        <CardHeader
          title="Sonuç"
          action={r && (r.readyForSale ? <Badge tone="green">Satışa uygun</Badge> : <Badge tone="burgundy">Satışa hazır değil</Badge>)}
        />
        {!r ? (
          <p className="p-5 text-sm text-muted">Hesaplama için girdileri doldurun.</p>
        ) : (
          <div className="space-y-4 p-5 text-sm">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5">
              <dt className="text-muted">Başabaş fiyatı</dt>
              <dd className="text-right">{usd(r.breakEvenPrice)}</dd>
              <dt className="text-muted">Minimum kabul edilebilir</dt>
              <dd className="text-right">{usd(r.minimumAcceptablePrice)}</dd>
              <dt className="text-muted">Hedef marj fiyatı</dt>
              <dd className="text-right">{usd(r.targetMarginPrice)}</dd>
              <dt className="text-muted">Rekabetçi fiyat</dt>
              <dd className="text-right">{usd(r.competitivePrice)}</dd>
              <dt className="font-medium">Önerilen normal fiyat</dt>
              <dd className="text-right font-medium">{usd(r.recommendedRegularPrice)}</dd>
              <dt className="text-muted">Önerilen promosyon fiyatı</dt>
              <dd className="text-right">{r.recommendedPromotionalPrice ? `${usd(r.recommendedPromotionalPrice)} (%${r.maxSafeDiscountPct})` : "—"}</dd>
            </dl>
            {b && (
              <div>
                <p className="mb-1 font-medium">Mevcut fiyatta maliyet kırılımı</p>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                  {(
                    [
                      ["Net satış geliri", b.netSalesRevenue],
                      ["Üretim", b.productionCost],
                      ["Kargo", b.shippingCost],
                      ["Listing fee", b.listingFee],
                      ["Transaction fee", b.transactionFee],
                      ["Payment processing", b.paymentProcessingFee],
                      ["Regulatory fee", b.regulatoryFee],
                      ["Döviz dönüşümü", b.currencyConversionFee],
                      ["Offsite Ads", b.offsiteAdsFee],
                      ["Etsy Ads", b.etsyAdsCost],
                      ["İade/değişim rezervi", b.refundReserve],
                      ["Diğer", b.otherCosts],
                    ] as const
                  ).map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt className="text-muted">{k}</dt>
                      <dd className="text-right">{usd(v)}</dd>
                    </div>
                  ))}
                  <dt className="font-medium">Net katkı kârı</dt>
                  <dd className={`text-right font-medium ${b.contributionProfit < 0 ? "text-burgundy" : ""}`}>
                    {usd(b.contributionProfit)} {b.contributionMarginPct !== null && `(%${b.contributionMarginPct})`}
                  </dd>
                </dl>
              </div>
            )}
            {r.warnings.length > 0 && (
              <ul className="list-disc space-y-0.5 pl-5 text-xs text-[#7a5300]">
                {r.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
