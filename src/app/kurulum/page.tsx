import { BrandMark } from "@/components/brand/brand-mark";
import Link from "next/link";
import { redirect } from "next/navigation";
import { logoutAction } from "@/app/actions/auth";
import { createFirstShopAction } from "@/app/actions/shops";
import { ActionForm } from "@/components/settings-forms";
import { Field, Input, Select } from "@/components/ui";
import { getPortalLinks } from "@/lib/auth/access";
import { requireUser } from "@/lib/auth/session";
import { countMyShops } from "@/lib/data/shops";
import { BUSINESS_TYPE_LABELS, BUSINESS_TYPES } from "@/lib/domain/shops";

export const metadata = { title: "Mağazanızı kurun" };

/**
 * Mağazası olmayan hesabın ilk ekranı. Mağazasız davet edilen kişi burada kendi
 * mağazasını açar ve sahibi olur; Etsy/API anahtarlarını sonra kendi Ayarlar →
 * Entegrasyonlar sayfasından girer. Başkasının mağazasını görmez.
 */
export default async function SetupPage() {
  const user = await requireUser();
  if ((await countMyShops()) > 0) redirect("/");
  if ((await getPortalLinks()).length > 0) redirect("/portal");
  return (
    <main className="min-h-screen bg-charcoal px-4 py-10">
      <div className="mx-auto w-full max-w-2xl rounded-lg bg-ivory p-8 sm:p-10">
        <div className="mb-6">
          <BrandMark sub="Kurulum" />
        </div>
        <h1 className="text-3xl leading-tight">Hoş geldiniz! Önce mağazanızı tanımlayın</h1>
        <p className="mt-2 text-sm text-muted">
          Craftspire her Etsy mağazasını ayrı bir çalışma alanı olarak tutar. Burada açtığınız mağazanın sahibi sizsiniz; ürünleriniz, ilanlarınız ve
          anahtarlarınız yalnızca sizin (ve davet ettiğiniz ekibin) görebileceği yerde durur.
        </p>
        <ol className="mt-4 space-y-2 text-sm">
          {[
            ["Mağazanızı oluşturun", "Etsy'deki mağaza adınız, ne sattığınız (iş modeli) ve ürün kodlarının ön eki."],
            ["Etsy API anahtarınızı bağlayın", "Ayarlar → Entegrasyonlar'dan kendi Etsy uygulama anahtarınızı (ve isterseniz AI anahtarınızı) girin. Anahtar olmadan da her şey elle çalışır."],
            ["“Nereden başlamalı?” kartını izleyin", "Genel Bakış'taki kart, mağazanız için sıradaki adımı gösterir."],
          ].map(([t, d], i) => (
            <li key={t} className="flex gap-3 rounded-md border border-line bg-white px-3 py-2">
              <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-charcoal text-xs text-ivory">{i + 1}</span>
              <span>
                <span className="font-medium">{t}</span>
                <span className="block text-muted">{d}</span>
              </span>
            </li>
          ))}
        </ol>
        <div className="mt-6 rounded-md border border-line bg-white p-5">
          <ActionForm action={createFirstShopAction} submitLabel="Mağazamı oluştur" resetOnSuccess={false}>
            <Field label="Mağaza adı" htmlFor="shop-name" hint="Etsy'deki mağaza adınız.">
              <Input id="shop-name" name="name" required maxLength={80} placeholder="ör. MythicMinis" />
            </Field>
            <Field label="Ne satıyorsunuz?" htmlFor="shop-type">
              <Select id="shop-type" name="businessType" defaultValue="FIGURE_3D">
                {BUSINESS_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {BUSINESS_TYPE_LABELS[t]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Ürün kodu ön eki" htmlFor="shop-sku" hint="2–4 büyük harf; ürünleriniz MM-0001 gibi numaralanır.">
              <Input id="shop-sku" name="skuPrefix" required maxLength={4} placeholder="MM" className="uppercase" />
            </Field>
          </ActionForm>
        </div>
        <div className="mt-6 flex items-center justify-between border-t border-line pt-4 text-xs text-muted">
          <span>{user.label}</span>
          {user.mode === "supabase" && (
            <Link className="text-teal hover:underline" href="/sifre-belirle">
              Şifremi değiştir
            </Link>
          )}
          <form action={logoutAction}>
            <button className="text-teal hover:underline">Çıkış yap</button>
          </form>
        </div>
      </div>
    </main>
  );
}
