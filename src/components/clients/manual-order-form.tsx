"use client";
import { useActionState, useState } from "react";
import type { ActionState } from "@/app/actions/products";
import { FormStatus } from "@/components/form-status";
import { Button, Field, Input, Select } from "@/components/ui";

export interface OrderableRule {
  id: string;
  label: string;
  unitPrice: number;
  currency: string;
}

const money = (v: number, c: string) => v.toLocaleString("en-US", { style: "currency", currency: /^[A-Z]{3}$/.test(c) ? c : "USD" });

/** Portal: fiyat listesinden tek sipariş. Tutar anında gösterilir; kesin tutarı sunucu (veritabanı) hesaplar. */
export function ManualOrderForm({ rules, action }: { rules: OrderableRule[]; action: (s: ActionState, f: FormData) => Promise<ActionState> }) {
  const [state, formAction, pending] = useActionState(action, {});
  const [ruleId, setRuleId] = useState(rules[0]?.id ?? "");
  const [qty, setQty] = useState("1");
  const rule = rules.find((r) => r.id === ruleId);
  const q = Number(qty);
  const total = rule && Number.isInteger(q) && q > 0 ? Math.round(rule.unitPrice * q * 100) / 100 : null;
  return (
    <form action={formAction} className="grid gap-3 md:grid-cols-3" data-testid="manual-order">
      <div className="md:col-span-2">
        <Field label="Ürün" htmlFor="mo-rule">
          <Select id="mo-rule" name="ruleId" value={ruleId} onChange={(e) => setRuleId(e.target.value)} required>
            {rules.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label} — {money(r.unitPrice, r.currency)}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Adet" htmlFor="mo-qty">
        <Input id="mo-qty" name="quantity" type="number" min={1} max={999} step={1} value={qty} onChange={(e) => setQty(e.target.value)} required />
      </Field>
      <Field label="Etsy sipariş no (varsa)" htmlFor="mo-ref">
        <Input id="mo-ref" name="orderRef" maxLength={60} />
      </Field>
      <div className="md:col-span-2">
        <Field label="Varyasyon / not" htmlFor="mo-var">
          <Input id="mo-var" name="variations" maxLength={300} placeholder="ör. Painted, 12 inch" />
        </Field>
      </div>
      <Field label="Alıcı adı" htmlFor="mo-name">
        <Input id="mo-name" name="shipName" maxLength={120} />
      </Field>
      <Field label="Adres" htmlFor="mo-a1">
        <Input id="mo-a1" name="shipAddress1" maxLength={200} />
      </Field>
      <Field label="Adres 2" htmlFor="mo-a2">
        <Input id="mo-a2" name="shipAddress2" maxLength={200} />
      </Field>
      <Field label="Şehir" htmlFor="mo-city">
        <Input id="mo-city" name="shipCity" maxLength={120} />
      </Field>
      <Field label="Eyalet" htmlFor="mo-state">
        <Input id="mo-state" name="shipState" maxLength={60} />
      </Field>
      <Field label="Posta kodu" htmlFor="mo-zip">
        <Input id="mo-zip" name="shipZip" maxLength={20} />
      </Field>
      <Field label="Ülke" htmlFor="mo-country">
        <Input id="mo-country" name="shipCountry" maxLength={60} defaultValue="United States" />
      </Field>
      <div className="flex flex-wrap items-center gap-4 rounded-md border border-line bg-ivory px-4 py-3 md:col-span-full">
        <p className="text-sm">
          Ödeyeceğiniz tutar:{" "}
          <b className="text-lg tabular-nums" data-testid="manual-order-total">
            {total === null || !rule ? "—" : money(total, rule.currency)}
          </b>
        </p>
        <Button type="submit" disabled={pending || !rule}>
          {pending ? "Gönderiliyor…" : "Siparişi gönder"}
        </Button>
        <FormStatus state={state} />
      </div>
    </form>
  );
}
