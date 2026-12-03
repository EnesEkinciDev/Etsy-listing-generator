import { importMetricsAction, importOrdersAction } from "@/app/actions/imports";
import { CsvImportForm } from "@/components/csv-import-form";
import { Card, CardHeader, Notice, PageHeader } from "@/components/ui";

export const metadata = { title: "Analitik" };

export default function AnalyticsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Analitik"
        description="Etsy API bağlantısı olmadan gerçek mağaza verisini CSV ile içe aktarın. Ürün bazlı metrikler, kazanan ürün analizi ve tahmin motoru Faz 7'de gelir."
      />
      <Notice tone="teal" title="Veri doğruluğu">
        İçe aktarılan veriler “İçe aktarıldı” olarak işaretlenir ve gerçek veri sayılır. Hatalı satır varsa dosyanın tamamı reddedilir; kısmi
        içe aktarma yapılmaz. Aynı order_id tekrar yüklenirse atlanır.
      </Notice>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Siparişler"
            description={
              <>
                Sütunlar: order_id, ordered_at, is_sample, gross_revenue, contribution_profit (ops.), currency.{" "}
                <a className="text-teal underline" href="/templates/orders-template.csv" download>
                  Şablonu indir
                </a>
              </>
            }
          />
          <div className="p-5">
            <CsvImportForm action={importOrdersAction} label="Siparişleri içe aktar" />
          </div>
        </Card>
        <Card>
          <CardHeader
            title="Günlük mağaza metrikleri"
            description={
              <>
                Sütunlar: date, visits, ad_spend, ad_revenue, active_listings (boş = bilinmiyor).{" "}
                <a className="text-teal underline" href="/templates/daily-metrics-template.csv" download>
                  Şablonu indir
                </a>
              </>
            }
          />
          <div className="p-5">
            <CsvImportForm action={importMetricsAction} label="Metrikleri içe aktar" />
          </div>
        </Card>
      </div>
    </div>
  );
}
