import { portalUpdateShopAction } from "@/app/actions/portal";
import { ActionForm } from "@/components/settings-forms";
import { Card, CardHeader, Field, Input, PageHeader } from "@/components/ui";
import { getPortal } from "@/lib/portal";

export const metadata = { title: "Mağaza bilgilerim" };

export default async function PortalShopPage() {
  const p = await getPortal();
  if (p.kind !== "ok") return null;
  const c = p.client;
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title="Mağaza bilgilerim"
        description="Siparişlerinizi doğru mağazayla eşleştirmemiz ve size ulaşabilmemiz için Etsy mağazanızı ve iletişim bilgilerinizi tanımlayın."
      />
      <Card>
        <CardHeader title="Etsy mağazanız" description={`Giriş e-postanız: ${p.user.email ?? p.user.label}`} />
        <div className="p-5">
          <ActionForm action={portalUpdateShopAction} resetOnSuccess={false} submitLabel="Kaydet">
            <Field label="Etsy mağaza adı" htmlFor="s-shop" hint="Etsy'de görünen adı (ör. MinorDeitiesUS).">
              <Input id="s-shop" name="etsyShopName" required maxLength={120} defaultValue={c.etsyShopName ?? ""} />
            </Field>
            <Field label="Etsy mağaza linki" htmlFor="s-url" hint="etsy.com/shop/MagazaAdi biçiminde; yalnızca adı da yazabilirsiniz.">
              <Input id="s-url" name="etsyShopUrl" maxLength={300} defaultValue={c.etsyShopUrl ?? ""} placeholder="etsy.com/shop/MagazaAdi" />
            </Field>
            <Field label="Yetkili kişi (ad soyad)" htmlFor="s-name">
              <Input id="s-name" name="contactName" maxLength={120} defaultValue={c.contactName ?? ""} autoComplete="name" />
            </Field>
            <Field label="Telefon / WhatsApp" htmlFor="s-phone">
              <Input id="s-phone" name="phone" type="tel" maxLength={40} defaultValue={c.phone ?? ""} autoComplete="tel" />
            </Field>
          </ActionForm>
        </div>
      </Card>
      <Card>
        <CardHeader title="Bilmeniz gerekenler" />
        <ul className="list-disc space-y-2 p-5 pl-9 text-sm">
          <li>
            Fiyatlarınızı <b>Fiyat listesi</b> sayfasında görürsünüz. Fiyatları ekibimiz belirler; sipariş verirken ödeyeceğiniz toplam otomatik hesaplanır.
          </li>
          <li>
            Siparişlerinizi <b>Siparişler</b> sayfasından Etsy dosyasıyla toplu ya da tek tek boy seçerek gönderirsiniz. Dosyayı nereden indireceğiniz{" "}
            <b>Dosyayı nereden alırım?</b> sayfasında adım adım anlatılıyor.
          </li>
          <li>Sipariş durumu: Alındı → Üretimde → Boyanıyor (boyalı figürde) → Paketlendi → Kargolandı → Teslim edildi. Kargo takip kodu kargolanınca siparişin yanında görünür.</li>
          <li>Hesap adınız (“{c.name}”) ekibimiz tarafından verilir; değiştirmek isterseniz bize yazın.</li>
        </ul>
      </Card>
    </div>
  );
}
