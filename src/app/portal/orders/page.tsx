import Link from "next/link";
import { portalCreateOrderAction, portalUploadOrdersAction } from "@/app/actions/portal";
import { ManualOrderForm } from "@/components/clients/manual-order-form";
import { EtsyExportGuide } from "@/components/clients/etsy-export-guide";
import { OrderUploadForm } from "@/components/clients/order-upload-form";
import { OrdersTable } from "@/components/clients/tables";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import { effectiveRulesFor } from "@/lib/domain/client-pricing";
import { getPortal, listPortalOrders, listPortalPriceRules } from "@/lib/portal";

export const metadata = { title: "Siparişler" };

export default async function PortalOrders() {
  const p = await getPortal();
  if (p.kind !== "ok") return null;
  const [orders, allRules] = await Promise.all([listPortalOrders(p), listPortalPriceRules(p)]);
  const rules = effectiveRulesFor(allRules, p.client.id);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Siparişler"
        description="Etsy sipariş dosyanızı (CSV veya Excel) yükleyin ya da fiyat listesinden tek tek girin. Ödeyeceğiniz tutar fiyat listemize göre hemen hesaplanır."
      />
      <Card>
        <CardHeader title="Tek sipariş gir" description="Fiyat listesindeki bir ürünü seçin; tutar anında görünür." />
        <div className="p-5">
          {rules.length === 0 ? (
            <p className="text-sm text-muted">Fiyat listeniz henüz hazır değil. Ekibimiz fiyatları girince buradan sipariş verebilirsiniz; dosya yüklemek her zaman mümkün.</p>
          ) : (
            <ManualOrderForm rules={rules.map((r) => ({ id: r.id, label: r.label, unitPrice: r.unitPrice, currency: r.currency }))} action={portalCreateOrderAction} />
          )}
        </div>
      </Card>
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
        <OrdersTable orders={orders} emptyText="Henüz sipariş yüklemediniz." />
      </Card>
    </div>
  );
}
