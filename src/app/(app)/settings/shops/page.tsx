import { createShopAction, switchShopAction } from "@/app/actions/shops";
import { SettingsNav } from "@/components/settings-nav";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Button, Card, CardHeader, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { getActiveShop, listShops } from "@/lib/data/shops";
import { BUSINESS_TYPE_LABELS, BUSINESS_TYPES } from "@/lib/domain/shops";

export const metadata = { title: "Mağazalar" };

export default async function ShopsPage() {
  const [shops, active] = await Promise.all([listShops(), getActiveShop()]);
  return (
    <div className="max-w-5xl">
      <PageHeader title="Ayarlar" description="Marka, üretim ve entegrasyon ayarları." />
      <SettingsNav active="/settings/shops" />
      <Notice tone="teal" title="Her mağaza kendi çalışma alanıdır">
        Ürünler, araştırma, fırsatlar, fiyatlar, ücret tablosu ve mağazaya özel anahtarlar mağazalar arasında karışmaz. Sol menüdeki “Mağaza” seçicisiyle
        geçiş yapın. Claude ve Etsy uygulama anahtarı (keystring + shared secret) gibi ortak anahtarlar bir kez girilir; her mağaza yalnızca kendi Etsy
        mağaza ID&apos;sini taşır.
      </Notice>

      <Card className="mt-6">
        <CardHeader title="Mağazalar" description={`${shops.length} mağaza`} />
        <table className="w-full text-sm">
          <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
            <tr>
              <th className="px-4 py-2">Mağaza</th>
              <th className="px-4 py-2">İş modeli</th>
              <th className="px-4 py-2">SKU</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {shops.map((s) => (
              <tr key={s.id} data-shop={s.name}>
                <td className="px-4 py-2 font-medium">
                  {s.name} {s.id === active.id && <Badge tone="teal">Etkin</Badge>}
                  {s.id === shops[0].id && <span className="ml-2 text-xs text-muted">ortak anahtarlar burada</span>}
                </td>
                <td className="px-4 py-2">{BUSINESS_TYPE_LABELS[s.businessType]}</td>
                <td className="px-4 py-2 font-mono text-xs">{s.skuPrefix}-0001</td>
                <td className="px-4 py-2 text-right">
                  {s.id !== active.id && (
                    <form action={switchShopAction}>
                      <input type="hidden" name="shopId" value={s.id} />
                      <Button variant="secondary" className="text-xs">
                        Bu mağazaya geç
                      </Button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card className="mt-6">
        <CardHeader
          title="Yeni mağaza ekle"
          description="Mağaza oluşturulunca iş modeline uygun ölçüler, malzemeler ve koleksiyonlarla başlar; ABD Etsy ücret tablosu kopyalanır."
        />
        <div className="p-5">
          <ActionForm action={createShopAction} submitLabel="Mağazayı oluştur" resetOnSuccess={false}>
            <Field label="Mağaza adı" htmlFor="shop-name" hint="Etsy'deki mağaza adı, ör. MinorDeitiesUS.">
              <Input id="shop-name" name="name" required maxLength={80} placeholder="MinorDeitiesUS" />
            </Field>
            <Field label="İş modeli" htmlFor="shop-type">
              <Select id="shop-type" name="businessType" defaultValue="FIGURE_3D">
                {BUSINESS_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {BUSINESS_TYPE_LABELS[t]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="SKU ön eki" htmlFor="shop-sku" hint="2–4 büyük harf. Ürünler MD-0001 gibi numaralanır.">
              <Input id="shop-sku" name="skuPrefix" required maxLength={4} placeholder="MD" className="uppercase" />
            </Field>
          </ActionForm>
        </div>
      </Card>
    </div>
  );
}
