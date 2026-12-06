"use client";
import { useActionState, useState } from "react";
import type { ActionState } from "@/app/actions/products";
import { FormStatus } from "@/components/form-status";
import { Button, Field, Input, Select } from "@/components/ui";
import { priceOrder, type ClientPriceRule } from "@/lib/domain/client-pricing";

type Finish = "UNPAINTED" | "PAINTED";
const FINISHES: { value: Finish; label: string; en: string }[] = [
  { value: "PAINTED", label: "Boyalı", en: "Painted" },
  { value: "UNPAINTED", label: "Boyasız", en: "Unpainted" },
];

const money = (v: number) => v.toLocaleString("en-US", { style: "currency", currency: "USD" });

/**
 * Portal: boy listesinden boy + bitiş seçerek sipariş. Tutar, müşterinin görebildiği
 * fiyat kurallarıyla anında gösterilir; kesin tutarı veritabanı aynı kurallarla hesaplar.
 */
export function SizedOrderForm({
  clientId,
  sizes,
  rules,
  action,
}: {
  clientId: string;
  sizes: { id: string; label: string }[];
  rules: ClientPriceRule[];
  action: (s: ActionState, f: FormData) => Promise<ActionState>;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const [itemName, setItemName] = useState("");
  const [sku, setSku] = useState("");
  const [sizeId, setSizeId] = useState(sizes[0]?.id ?? "");
  const [finish, setFinish] = useState<Finish>("PAINTED");
  const [qty, setQty] = useState("1");
  const size = sizes.find((s) => s.id === sizeId);
  const q = Number(qty);
  const priced =
    size && Number.isInteger(q) && q > 0
      ? priceOrder(rules, clientId, {
          sku: sku.trim() || null,
          itemName: itemName.trim() || null,
          variations: `Size: ${size.label}, Finish: ${FINISHES.find((f) => f.value === finish)!.en}`,
          sizeId,
          finish,
          quantity: q,
        })
      : null;

  return (
    <form action={formAction} className="grid gap-3 md:grid-cols-4" data-testid="sized-order">
      <div className="md:col-span-2">
        <Field label="Figür adı" htmlFor="so-item" hint="Etsy ilanınızdaki ad ya da karakter adı">
          <Input id="so-item" name="itemName" required minLength={2} maxLength={200} value={itemName} onChange={(e) => setItemName(e.target.value)} />
        </Field>
      </div>
      <Field label="Boy" htmlFor="so-size">
        <Select id="so-size" name="sizeId" value={sizeId} onChange={(e) => setSizeId(e.target.value)} required>
          {sizes.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Bitiş" htmlFor="so-finish">
        <Select id="so-finish" name="finish" value={finish} onChange={(e) => setFinish(e.target.value as Finish)}>
          {FINISHES.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Adet" htmlFor="so-qty">
        <Input id="so-qty" name="quantity" type="number" min={1} max={999} step={1} value={qty} onChange={(e) => setQty(e.target.value)} required />
      </Field>
      <Field label="SKU (varsa)" htmlFor="so-sku">
        <Input id="so-sku" name="sku" maxLength={80} value={sku} onChange={(e) => setSku(e.target.value)} />
      </Field>
      <Field label="Etsy sipariş no (varsa)" htmlFor="so-ref">
        <Input id="so-ref" name="orderRef" maxLength={60} />
      </Field>
      <Field label="Not" htmlFor="so-note">
        <Input id="so-note" name="note" maxLength={300} placeholder="ör. kaide rengi" />
      </Field>
      <Field label="Alıcı adı" htmlFor="so-name">
        <Input id="so-name" name="shipName" maxLength={120} />
      </Field>
      <Field label="Adres" htmlFor="so-a1">
        <Input id="so-a1" name="shipAddress1" maxLength={200} />
      </Field>
      <Field label="Adres 2" htmlFor="so-a2">
        <Input id="so-a2" name="shipAddress2" maxLength={200} />
      </Field>
      <Field label="Şehir" htmlFor="so-city">
        <Input id="so-city" name="shipCity" maxLength={120} />
      </Field>
      <Field label="Eyalet" htmlFor="so-state">
        <Input id="so-state" name="shipState" maxLength={60} />
      </Field>
      <Field label="Posta kodu" htmlFor="so-zip">
        <Input id="so-zip" name="shipZip" maxLength={20} />
      </Field>
      <Field label="Ülke" htmlFor="so-country">
        <Input id="so-country" name="shipCountry" maxLength={60} defaultValue="United States" />
      </Field>
      <div className="flex flex-wrap items-center gap-4 rounded-md border border-line bg-ivory px-4 py-3 md:col-span-full">
        <p className="text-sm">
          Ödeyeceğiniz tutar:{" "}
          <b className="text-lg tabular-nums" data-testid="sized-order-total">
            {priced?.amountDue == null ? "—" : money(priced.amountDue)}
          </b>
          {priced && priced.amountDue !== null && priced.unitPrice !== null && q > 1 && (
            <span className="ml-2 text-xs text-muted">
              ({q} × {money(priced.unitPrice)})
            </span>
          )}
          {priced && priced.amountDue === null && <span className="ml-2 text-xs text-muted">Bu boy için fiyat henüz yok; siparişiniz alınır, ekibimiz fiyatlandırır.</span>}
        </p>
        <Button type="submit" disabled={pending || !size}>
          {pending ? "Gönderiliyor…" : "Siparişi gönder"}
        </Button>
        <FormStatus state={state} />
      </div>
    </form>
  );
}
