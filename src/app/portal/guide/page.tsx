import { EtsyExportGuide } from "@/components/clients/etsy-export-guide";
import { PageHeader } from "@/components/ui";
import { getPortal } from "@/lib/portal";

export const metadata = { title: "Dosyayı nereden alırım?" };

export default async function PortalGuide() {
  const p = await getPortal();
  if (p.kind !== "ok") return null;
  return (
    <div className="max-w-3xl">
      <PageHeader title="Sipariş ve kazanç dosyasını nereden alırım?" description="Etsy menü adları ekranda İngilizce göründüğü için kalın yazılanlar Etsy'deki adlardır." />
      <EtsyExportGuide templateHref="/portal/template" />
    </div>
  );
}
