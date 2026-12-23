import { Field, Input } from "@/components/ui";
import type { SalesChannel } from "@/lib/domain/channels";

const pct = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(Math.round(v * 10_000) / 100));

/** Kanal formunun ortak alanları. Etsy'de ücretler mağazanın ücret tablosundan gelir. */
export function ChannelFields({ c, id }: { c?: SalesChannel; id: string }) {
  return (
    <>
      <Field label="Kanal adı" htmlFor={`name-${id}`}>
        <Input id={`name-${id}`} name="name" required maxLength={60} defaultValue={c?.name} placeholder="Shopify mağazam" />
      </Field>
      <Field label="Mağaza bağlantısı" htmlFor={`url-${id}`}>
        <Input id={`url-${id}`} name="url" type="url" defaultValue={c?.url ?? ""} placeholder="https://…" />
      </Field>
      <Field label="Fiyat farkı %" htmlFor={`adj-${id}`} hint="Bu kanaldaki fiyat: −10 yazarsanız %10 ucuz.">
        <Input id={`adj-${id}`} name="priceAdjustmentPct" type="number" step="0.01" min="-90" max="300" defaultValue={c?.priceAdjustmentPct ?? 0} />
      </Field>
      {c?.kind !== "ETSY" && (
        <>
          <Field label="Komisyon %" htmlFor={`com-${id}`} hint="Shopify Payments kullanıyorsanız 0.">
            <Input id={`com-${id}`} name="commissionPct" type="number" step="0.01" min="0" max="100" defaultValue={pct(c?.commissionPct)} placeholder="bilinmiyor" />
          </Field>
          <Field label="Ödeme ücreti %" htmlFor={`pay-${id}`} hint="Shopify Basic planında 2.9 (shopify.com/pricing, Aralık 2026).">
            <Input id={`pay-${id}`} name="paymentPct" type="number" step="0.01" min="0" max="100" defaultValue={pct(c?.paymentPct)} placeholder="bilinmiyor" />
          </Field>
          <Field label="Sabit ödeme ücreti $" htmlFor={`fix-${id}`} hint="Shopify'da 0.30.">
            <Input id={`fix-${id}`} name="paymentFixed" type="number" step="0.01" min="0" defaultValue={c?.paymentFixed ?? ""} placeholder="bilinmiyor" />
          </Field>
        </>
      )}
    </>
  );
}
