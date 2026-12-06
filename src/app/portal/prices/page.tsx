import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { formatMoney } from "@/lib/domain/client-orders";
import { effectiveRulesFor, isSizeOnlyRule, sizePriceFor } from "@/lib/domain/client-pricing";
import { FIGURE_FINISHES, FINISH_LABELS } from "@/lib/domain/figures";
import { getPortal, listPortalPriceRules, listPortalSizes } from "@/lib/portal";

export const metadata = { title: "Fiyat listesi" };

export default async function PortalPrices() {
  const p = await getPortal();
  if (p.kind !== "ok") return null;
  const [allRules, sizes] = await Promise.all([listPortalPriceRules(p), listPortalSizes(p)]);
  const rules = effectiveRulesFor(allRules, p.client.id).filter((r) => !isSizeOnlyRule(r));
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="Fiyat listesi" description="Sipariş başına ödeyeceğiniz üretim bedeli. Etsy dosyanızdaki satırlar bu listeye göre otomatik fiyatlanır." />
      {sizes.length > 0 && (
        <Card>
          <CardHeader title="Boy fiyatları" description="Adet başı üretim bedeli. Aşağıdaki ürüne özel fiyatlar varsa onlar geçerlidir." />
          <table className="w-full text-sm" data-testid="portal-size-prices">
            <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
              <tr>
                <th className="px-4 py-2">Boy</th>
                {FIGURE_FINISHES.map((f) => (
                  <th key={f} className="px-4 py-2 text-right">
                    {FINISH_LABELS[f]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {sizes.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-2 font-medium">{s.label}</td>
                  {FIGURE_FINISHES.map((f) => {
                    const r = sizePriceFor(allRules, p.client.id, s.id, f);
                    return (
                      <td key={f} className="px-4 py-2 text-right tabular-nums">
                        {r ? formatMoney(r.unitPrice, r.currency) : <span className="text-xs text-muted">fiyat bekleniyor</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <Card>
        <CardHeader title="Ürünler" description={`${rules.length} kalem`} />
        {rules.length === 0 ? (
          sizes.length > 0 ? (
            <p className="px-5 py-4 text-sm text-muted">Ürüne özel fiyat yok; yukarıdaki boy fiyatları geçerlidir.</p>
          ) : (
            <EmptyState title="Fiyat listesi henüz hazır değil">Ekibimiz fiyatları girdiğinde burada görünür.</EmptyState>
          )
        ) : (
          <table className="w-full text-sm" data-testid="portal-prices">
            <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
              <tr>
                <th className="px-4 py-2">Ürün</th>
                <th className="px-4 py-2">Eşleşme</th>
                <th className="px-4 py-2 text-right">Birim fiyat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rules.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2 font-medium">
                    {r.label}
                    {r.note && <p className="text-xs font-normal text-muted">{r.note}</p>}
                  </td>
                  <td className="px-4 py-2 text-xs text-muted">
                    {r.sku ? `SKU: ${r.sku}` : `Ürün adında “${r.keyword}”`}
                    {r.sizeId ? ` · boy: ${sizes.find((s) => s.id === r.sizeId)?.label ?? "—"}` : ""}
                    {r.finish ? ` · ${FINISH_LABELS[r.finish].toLocaleLowerCase("tr")}` : ""}
                    {r.variationKeyword ? ` · varyasyonda “${r.variationKeyword}”` : ""}
                  </td>
                  <td className="px-4 py-2 text-right font-medium">{formatMoney(r.unitPrice, r.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="border-t border-line px-5 py-3 text-xs text-muted">
          Listede olmayan bir ürün içeren sipariş “fiyat bekleniyor” olarak görünür; ekibimiz fiyatlandırınca tutar güncellenir.
        </p>
      </Card>
    </div>
  );
}
