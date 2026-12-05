import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { formatMoney } from "@/lib/domain/client-orders";
import { effectiveRulesFor } from "@/lib/domain/client-pricing";
import { getPortal, listPortalPriceRules } from "@/lib/portal";

export const metadata = { title: "Fiyat listesi" };

export default async function PortalPrices() {
  const p = await getPortal();
  if (p.kind !== "ok") return null;
  const rules = effectiveRulesFor(await listPortalPriceRules(p), p.client.id);
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="Fiyat listesi" description="Sipariş başına ödeyeceğiniz üretim bedeli. Etsy dosyanızdaki satırlar bu listeye göre otomatik fiyatlanır." />
      <Card>
        <CardHeader title="Ürünler" description={`${rules.length} kalem`} />
        {rules.length === 0 ? (
          <EmptyState title="Fiyat listesi henüz hazır değil">Ekibimiz fiyatları girdiğinde burada görünür.</EmptyState>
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
