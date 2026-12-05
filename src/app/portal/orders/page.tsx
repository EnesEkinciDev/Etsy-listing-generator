import Link from "next/link";
import { portalUploadOrdersAction } from "@/app/actions/portal";
import { EtsyExportGuide } from "@/components/clients/etsy-export-guide";
import { OrderUploadForm } from "@/components/clients/order-upload-form";
import { OrdersTable } from "@/components/clients/tables";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import { getPortal, listPortalOrders } from "@/lib/portal";

export const metadata = { title: "Siparişler" };

export default async function PortalOrders() {
  const p = await getPortal();
  if (p.kind !== "ok") return null;
  const orders = await listPortalOrders(p);
  return (
    <div className="space-y-6">
      <PageHeader title="Siparişler" description="Etsy sipariş dosyanızı (CSV veya Excel) yükleyin; ekibimiz üretime alır ve durumunu buradan görürsünüz." />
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
