"use client";
import { useActionState, useState, useTransition, type FormEvent } from "react";
import { submitApplicationAction } from "@/app/actions/applications";
import type { ActionState } from "@/app/actions/products";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";
import { APPLICATION_KIND_OPTIONS, APPLICATION_SERVICES, MONTHLY_ORDER_OPTIONS, type ApplicationKind } from "@/lib/domain/client-applications";

function Err({ state, name }: { state: ActionState; name: string }) {
  const m = state.fieldErrors?.[name];
  return m ? (
    <p className="mt-1 text-xs text-burgundy" role="alert">
      {m}
    </p>
  ) : null;
}

export function ApplicationForm({ initialKind = "STUDIO_USER" }: { initialKind?: ApplicationKind }) {
  const [state, dispatch, pending] = useActionState<ActionState, FormData>(submitApplicationAction, {});
  const [, startTransition] = useTransition();
  const [kind, setKind] = useState<ApplicationKind>(initialKind);
  // React'in form action'ı alanları sıfırlar; hata durumunda yazılanlar kaybolmasın diye elle gönderiyoruz.
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => dispatch(fd));
  };
  if (state.ok) {
    return (
      <div className="rounded-md border border-[#c9dfc6] bg-[#e7f1e6] p-5" role="status" data-testid="application-sent">
        <p className="font-semibold text-[#2e5b2b]">Başvurunuz alındı, teşekkürler!</p>
        <p className="mt-1 text-sm">
          İnceleyip en kısa sürede dönüş yapacağız. Onaylanırsa e-postanıza “şifrenizi belirleyin” bağlantısı içeren bir davet gelir.
          {kind === "STUDIO_USER"
            ? " Şifrenizi belirleyip girdiğinizde ilk iş kendi mağazanızı oluşturursunuz."
            : " Şifrenizi belirledikten sonra doğrudan müşteri portalına girersiniz."}{" "}
          Gereksiz kutusunu da kontrol edin.
        </p>
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} className="grid gap-4 md:grid-cols-2" noValidate>
      <fieldset className="md:col-span-2">
        <legend className="mb-1 block text-xs font-medium uppercase tracking-wide text-muted">Ne için başvuruyorsunuz?</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {APPLICATION_KIND_OPTIONS.map((o) => (
            <label key={o.value} className="flex cursor-pointer gap-2 rounded-md border border-line bg-white p-3 text-sm has-[:checked]:border-teal">
              <input
                type="radio"
                name="kind"
                value={o.value}
                checked={kind === o.value}
                onChange={() => setKind(o.value)}
                className="mt-1 accent-teal"
              />
              <span>
                <span className="font-medium">{o.label}</span>
                <span className="block text-xs text-muted">{o.description}</span>
              </span>
            </label>
          ))}
        </div>
        <Err state={state} name="kind" />
      </fieldset>
      {kind === "PRODUCTION_CLIENT" && (
        <fieldset className="md:col-span-2">
          <legend className="mb-1 block text-xs font-medium uppercase tracking-wide text-muted">Hangi ürün için?</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {APPLICATION_SERVICES.map((s, i) => (
              <label key={s.value} className="flex cursor-pointer gap-2 rounded-md border border-line bg-white p-3 text-sm has-[:checked]:border-teal">
                <input type="radio" name="businessType" value={s.value} defaultChecked={i === 0} className="mt-1 accent-teal" />
                <span>
                  <span className="font-medium">{s.label}</span>
                  <span className="block text-xs text-muted">{s.description}</span>
                </span>
              </label>
            ))}
          </div>
          <Err state={state} name="businessType" />
        </fieldset>
      )}
      <Field label="Ad soyad" htmlFor="a-name">
        <Input id="a-name" name="contactName" required maxLength={120} autoComplete="name" />
        <Err state={state} name="contactName" />
      </Field>
      <Field label="E-posta" htmlFor="a-email" hint="Onaylanırsa davet bu adrese gelir.">
        <Input id="a-email" name="email" type="email" required maxLength={254} autoComplete="email" />
        <Err state={state} name="email" />
      </Field>
      <Field label="Etsy mağaza adı" htmlFor="a-shop">
        <Input id="a-shop" name="etsyShopName" required maxLength={120} placeholder="ör. MinorDeitiesUS" />
        <Err state={state} name="etsyShopName" />
      </Field>
      <Field label="Etsy mağaza linki (isteğe bağlı)" htmlFor="a-url">
        <Input id="a-url" name="etsyShopUrl" maxLength={300} placeholder="etsy.com/shop/MagazaAdi" />
        <Err state={state} name="etsyShopUrl" />
      </Field>
      <Field label="Telefon / WhatsApp (isteğe bağlı)" htmlFor="a-phone">
        <Input id="a-phone" name="phone" type="tel" maxLength={40} autoComplete="tel" />
        <Err state={state} name="phone" />
      </Field>
      <Field label="Aylık sipariş sayınız (yaklaşık)" htmlFor="a-orders">
        <Select id="a-orders" name="monthlyOrders" defaultValue="">
          <option value="">Seçin (isteğe bağlı)</option>
          {MONTHLY_ORDER_OPTIONS.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </Select>
        <Err state={state} name="monthlyOrders" />
      </Field>
      <div className="md:col-span-2">
        <Field label="Ne satıyorsunuz? (isteğe bağlı)" htmlFor="a-products">
          <Textarea id="a-products" name="products" rows={2} maxLength={1000} placeholder="ör. 8–12 inch boyalı mitoloji figürleri" />
          <Err state={state} name="products" />
        </Field>
      </div>
      <div className="md:col-span-2">
        <Field label="Eklemek istedikleriniz (isteğe bağlı)" htmlFor="a-message">
          <Textarea id="a-message" name="message" rows={3} maxLength={2000} />
          <Err state={state} name="message" />
        </Field>
      </div>
      {/* Bot tuzağı: insanlar görmez. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label htmlFor="a-website">Web sitesi</label>
        <input id="a-website" name="website" tabIndex={-1} autoComplete="off" />
      </div>
      <div className="md:col-span-2">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="consent" className="mt-1 accent-teal" />
          <span>Başvurumu değerlendirmek için bu bilgilerin saklanmasını ve benimle e-posta/telefonla iletişime geçilmesini kabul ediyorum.</span>
        </label>
        <Err state={state} name="consent" />
      </div>
      <div className="flex flex-wrap items-center gap-3 md:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Gönderiliyor…" : "Başvuruyu gönder"}
        </Button>
        {state.error && (
          <p className="text-sm text-burgundy" role="alert">
            {state.error}
          </p>
        )}
      </div>
    </form>
  );
}
