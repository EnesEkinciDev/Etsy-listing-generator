import Link from "next/link";
import { portalCreateOrderAction, portalCreateSizedOrderAction, portalUploadOrdersAction } from "@/app/actions/portal";
import { SizedOrderForm } from "@/components/clients/sized-order-form";
import { ManualOrderForm } from "@/components/clients/manual-order-form";
import { EtsyExportGuide } from "@/components/clients/etsy-export-guide";
import { OrderUploadForm } from "@/components/clients/order-upload-form";
import { OrdersTable } from "@/components/clients/tables";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import { effectiveRulesFor, isSizeOnlyRule } from "@/lib/domain/client-pricing";
import { getPortal, listPortalOrders, listPortalPriceRules, listPortalSizes } from "@/lib/portal";

export const metadata = { title: "Siparişler" };

export default async function PortalOrders() {
  const p = await getPortal();
  if (p.kind !== "ok") return null;
  const [orders, allRules, sizes] = await Promise.all([listPortalOrders(p), listPortalPriceRules(p), listPortalSizes(p)]);
  // Boy fiyatları boy formunda seçilir; ürün listesi formunda yalnızca ada/SKU'ya bağlı fiyatlar.
  const rules = effectiveRulesFor(allRules, p.client.id).filter((r) => !(sizes.length && isSizeOnlyRule(r)));
  const sizeLabels = Object.fromEntries(sizes.map((s) => [s.id, s.label]));
  return (
    <div className="space-y-6">
      <PageHeader
        title="Siparişler"
        description="Etsy sipariş dosyanızı (CSV veya Excel) yükleyin ya da fiyat listesinden tek tek girin. Ödeyeceğiniz tutar fiyat listemize göre hemen hesaplanır."
      />
      {sizes.length > 0 && (
        <Card>
          <CardHeader title="Boy seçerek sipariş ver" description="Figür adını yazın, boy ve boyalı/boyasız seçin; ödeyeceğiniz tutar anında görünür." />
          <div className="p-5">
            <SizedOrderForm
              clientId={p.client.id}
              sizes={sizes.map((s) => ({ id: s.id, label: s.label }))}
              rules={allRules}
              action={portalCreateSizedOrderAction}
            />
          </div>
        </Card>
      )}
      {(sizes.length === 0 || rules.length > 0) && (
      <Card>
        <CardHeader title={sizes.length ? "Fiyat listesinden sipariş" : "Tek sipariş gir"} description="Fiyat listesindeki bir ürünü seçin; tutar anında görünür." />
        <div className="p-5">
          {rules.length === 0 ? (
            <p className="text-sm text-muted">Fiyat listeniz henüz hazır değil. Ekibimiz fiyatları girince buradan sipariş verebilirsiniz; dosya yüklemek her zaman mümkün.</p>
          ) : (
            <ManualOrderForm rules={rules.map((r) => ({ id: r.id, label: r.label, unitPrice: r.unitPrice, currency: r.currency }))} action={portalCreateOrderAction} />
          )}
        </div>
      </Card>
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
        <Card>
          <CardHeader
            title="Dosya yükle"
            description={
              <>
                Etsy → Order Items CSV önerilir. Nasıl indirilir?{" "}
                <Link className="text-teal underline" href="/portal/guide">
                  Adım adım rehber
                </Link>
              </>
            }
          />
          <div className="p-5">
            <OrderUploadForm action={portalUploadOrdersAction} />
            <p className="mt-3 text-xs text-muted">
              Hatalı satır varsa dosyanın tamamı reddedilir ve hangi satırın sorunlu olduğu gösterilir. Daha önce yüklenen siparişler tekrar eklenmez.
            </p>
          </div>
        </Card>
        <EtsyExportGuide compact templateHref="/portal/template" />
      </div>
      <Card>
        <CardHeader title="Tüm siparişler" description={`${orders.length} satır`} />
        <OrdersTable orders={orders} sizeLabels={sizeLabels} emptyText="Henüz sipariş yüklemediniz." />
      </Card>
    </div>
  );
}
