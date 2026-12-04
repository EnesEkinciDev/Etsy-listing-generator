"use client";
import { useActionState, useState } from "react";
import type { ActionState } from "@/app/actions/products";
import { FieldError, FormStatus } from "@/components/form-status";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";
import { PRODUCT_TYPE_LABELS, PRODUCT_TYPES, REPEAT_TYPE_LABELS, REPEAT_TYPES, type Collection, type Product } from "@/lib/domain/types";

export function ProductForm({
  action,
  collections,
  product,
  submitLabel,
}: {
  action: (s: ActionState, f: FormData) => Promise<ActionState>;
  collections: Collection[];
  product?: Product;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const [type, setType] = useState(product?.productType ?? "SEAMLESS_WALLPAPER");
  const isMural = type === "WALLPAPER_MURAL";
  return (
    <form action={formAction} className="grid gap-4 md:grid-cols-2">
      <Field label="Ürün adı" htmlFor="name">
        <Input id="name" name="name" defaultValue={product?.name} required maxLength={120} placeholder="ör. Midnight Hellebore" />
        <FieldError state={state} name="name" />
      </Field>
      <Field label="Ürün tipi" htmlFor="productType" hint="Seamless ve mural ürünler ayrı iş akışlarına sahiptir.">
        <Select id="productType" name="productType" value={type} onChange={(e) => setType(e.target.value as typeof type)}>
          {PRODUCT_TYPES.map((t) => (
            <option key={t} value={t}>
              {PRODUCT_TYPE_LABELS[t]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Koleksiyon" htmlFor="collectionId">
        <Select id="collectionId" name="collectionId" defaultValue={product?.collectionId ?? ""}>
          <option value="">— Seçilmedi —</option>
          {collections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Tekrar tipi" htmlFor="repeatType" hint={isMural ? "Mural ürünler tekrarsızdır." : "Ürüne özel; üretim partneriyle doğrulanmalı."}>
        <Select id="repeatType" name="repeatType" defaultValue={product?.repeatType ?? ""} disabled={isMural}>
          <option value="">— Belirlenmedi —</option>
          {REPEAT_TYPES.filter((r) => r !== "NONE").map((r) => (
            <option key={r} value={r}>
              {REPEAT_TYPE_LABELS[r]}
            </option>
          ))}
        </Select>
        <FieldError state={state} name="repeatType" />
      </Field>
      {!isMural && (
        <>
          <Field label="Tekrar genişliği (inç)" htmlFor="repeatWidthIn" hint="Panel genişliğiyle aynı olmak zorunda değil.">
            <Input id="repeatWidthIn" name="repeatWidthIn" type="number" step="0.001" min="0" defaultValue={product?.repeatWidthIn ?? ""} />
          </Field>
          <Field label="Tekrar yüksekliği (inç)" htmlFor="repeatHeightIn">
            <Input id="repeatHeightIn" name="repeatHeightIn" type="number" step="0.001" min="0" defaultValue={product?.repeatHeightIn ?? ""} />
            <FieldError state={state} name="repeatHeightIn" />
          </Field>
        </>
      )}
      <Field label="Birincil keyword (EN)" htmlFor="primaryKeyword">
        <Input id="primaryKeyword" name="primaryKeyword" defaultValue={product?.primaryKeyword ?? ""} placeholder="dark botanical wallpaper" />
      </Field>
      <Field label="Hedef oda" htmlFor="targetRoom">
        <Input id="targetRoom" name="targetRoom" defaultValue={product?.targetRoom ?? ""} placeholder="powder room, bedroom…" />
      </Field>
      <Field label="Tasarım stili" htmlFor="designStyle">
        <Input id="designStyle" name="designStyle" defaultValue={product?.designStyle ?? ""} placeholder="Arts and Crafts, Chinoiserie…" />
      </Field>
      <Field label="Hedef pazar" htmlFor="targetMarket">
        <Input id="targetMarket" name="targetMarket" defaultValue={product?.targetMarket ?? "US"} maxLength={10} />
      </Field>
      <Field label="Hazırlık süresi (gün)" htmlFor="processingTimeDays">
        <Input id="processingTimeDays" name="processingTimeDays" type="number" min="0" max="60" defaultValue={product?.processingTimeDays ?? ""} />
      </Field>
      <Field label="Üretim lokasyonu" htmlFor="productionLocation" hint="Printseekers tarafından doğrulanmadan müşteriye gösterilmez.">
        <Input id="productionLocation" name="productionLocation" defaultValue={product?.productionLocation ?? ""} />
      </Field>
      <div className="md:col-span-2">
        <Field label="Notlar" htmlFor="notes">
          <Textarea id="notes" name="notes" rows={3} defaultValue={product?.notes ?? ""} />
        </Field>
      </div>
      <div className="flex items-center gap-4 md:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Kaydediliyor…" : submitLabel}
        </Button>
        <FormStatus state={state} />
      </div>
    </form>
  );
}
