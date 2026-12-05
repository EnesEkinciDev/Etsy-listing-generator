import { Field, Input, Textarea } from "@/components/ui";
import type { ClientEarning } from "@/lib/domain/client-orders";

const val = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));

/** Aylık kazanç formu alanları. `team`: ekip alanları (üretim payı, ekip notu) eklenir. */
export function EarningFields({ team, defaults, month }: { team: boolean; defaults?: ClientEarning | null; month: string }) {
  const k = defaults?.id ?? month;
  return (
    <>
      <Field label="Ay" htmlFor={`month-${k}`}>
        <Input id={`month-${k}`} name="month" type="month" required defaultValue={month} />
      </Field>
      <Field label="Brüt satış (USD)" htmlFor={`gross-${k}`} hint="Etsy aylık özetindeki Sales.">
        <Input id={`gross-${k}`} name="grossSales" inputMode="decimal" defaultValue={val(defaults?.grossSales)} placeholder="ör. 1250.00" />
      </Field>
      <Field label="Etsy ücretleri (USD)" htmlFor={`fees-${k}`} hint="Fees: listeleme, işlem, ödeme işleme.">
        <Input id={`fees-${k}`} name="etsyFees" inputMode="decimal" defaultValue={val(defaults?.etsyFees)} />
      </Field>
      <Field label="Reklam (USD)" htmlFor={`ads-${k}`} hint="Etsy Ads + Offsite Ads.">
        <Input id={`ads-${k}`} name="adSpend" inputMode="decimal" defaultValue={val(defaults?.adSpend)} />
      </Field>
      <Field label="Net kazanç (USD)" htmlFor={`net-${k}`} hint="Aylık özetteki net tutar.">
        <Input id={`net-${k}`} name="netEarnings" inputMode="decimal" defaultValue={val(defaults?.netEarnings)} />
      </Field>
      {team ? (
        <>
          <Field label="Üretim payı (USD)" htmlFor={`share-${k}`} hint="Bizim payımız / bu ayın üretim bedeli. Müşteri görür ama değiştiremez.">
            <Input id={`share-${k}`} name="ourShare" inputMode="decimal" defaultValue={val(defaults?.ourShare)} />
          </Field>
          <Field label="Ekip notu" htmlFor={`tnote-${k}`}>
            <Textarea id={`tnote-${k}`} name="teamNote" rows={2} maxLength={1000} defaultValue={defaults?.teamNote ?? ""} />
          </Field>
        </>
      ) : (
        <Field label="Not" htmlFor={`cnote-${k}`}>
          <Textarea id={`cnote-${k}`} name="clientNote" rows={2} maxLength={1000} defaultValue={defaults?.clientNote ?? ""} />
        </Field>
      )}
    </>
  );
}

/** Bu ay, YYYY-MM. */
export const currentMonth = () => new Date().toISOString().slice(0, 7);
