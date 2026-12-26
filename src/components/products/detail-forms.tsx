"use client";
import { useActionState, useState } from "react";
import type { ActionState } from "@/app/actions/products";
import { STATUS_LABELS } from "@/components/badges";
import { FormStatus } from "@/components/form-status";
import { Button, Field, Input, Select } from "@/components/ui";
import { LIFECYCLE_STATUSES, SIZE_KIND_LABELS, type LifecycleStatus, type Material, type ProductSize } from "@/lib/domain/types";

type Act = (s: ActionState, f: FormData) => Promise<ActionState>;

export function StatusForm({ action, current, etsyListingId }: { action: Act; current: LifecycleStatus; etsyListingId: string | null }) {
  const [state, formAction, pending] = useActionState(action, {});
  const [status, setStatus] = useState<LifecycleStatus>(current);
  const needsApproval = status === "PUBLISHED" || status === "SCALING";
  return (
    <form action={formAction} className="space-y-3">
      <Field label="Yaşam döngüsü durumu" htmlFor="status">
        <Select id="status" name="status" value={status} onChange={(e) => setStatus(e.target.value as LifecycleStatus)}>
          {LIFECYCLE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </Select>
      </Field>
      {status === "PUBLISHED" && (
        <Field label="Etsy listing ID" htmlFor="etsyListingId" hint="Etsy API bağlı değil: sistem yayın yapmaz, yalnızca manuel yayımladığınız ilanı kaydeder. Ürün yalnızca başka bir kanalda yayındaysa boş bırakın.">
          <Input id="etsyListingId" name="etsyListingId" inputMode="numeric" defaultValue={etsyListingId ?? ""} />
        </Field>
      )}
      {needsApproval && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="confirm" className="mt-1" />
          <span>{status === "PUBLISHED" ? "Bu ürünün satış kanalında yayında olduğunu onaylıyorum." : "Ölçeklemeyi (olası harcama artışı) onaylıyorum."}</span>
        </label>
      )}
      <Button type="submit" disabled={pending || status === current} variant="secondary">
        Durumu güncelle
      </Button>
      <FormStatus state={state} />
    </form>
  );
}

export function VariantForm({ action, materials, sizes }: { action: Act; materials: Material[]; sizes: ProductSize[] }) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="grid items-end gap-3 md:grid-cols-7">
      <Field label="Malzeme" htmlFor="materialId">
        <Select id="materialId" name="materialId" required>
          {materials
            .filter((m) => m.active)
            .map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
        </Select>
      </Field>
      <Field label="Ölçü" htmlFor="sizeId">
        <Select id="sizeId" name="sizeId" required>
          {sizes
            .filter((s) => s.active)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {SIZE_KIND_LABELS[s.kind]} · {s.label}
              </option>
            ))}
        </Select>
      </Field>
      <Field label="Üretim maliyeti $" htmlFor="productionCost">
        <Input id="productionCost" name="productionCost" type="number" step="0.01" min="0" placeholder="bilinmiyor" />
      </Field>
      <Field label="Kargo maliyeti $" htmlFor="shippingCost">
        <Input id="shippingCost" name="shippingCost" type="number" step="0.01" min="0" placeholder="bilinmiyor" />
      </Field>
      <Field label="Satış fiyatı $" htmlFor="price">
        <Input id="price" name="price" type="number" step="0.01" min="0" />
      </Field>
      <Field label="Maliyet kaynağı" htmlFor="costSource">
        <Input id="costSource" name="costSource" placeholder="Printseekers teklifi…" />
      </Field>
      <Button type="submit" disabled={pending}>
        Ekle
      </Button>
      <div className="md:col-span-7">
        <FormStatus state={state} />
      </div>
    </form>
  );
}

export function ArtworkUploadForm({ action }: { action: Act }) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-3">
      <Field label="Orijinal desen dosyası" htmlFor="file" hint="PNG, JPEG, TIFF veya WEBP · en fazla 200 MB · dosya değiştirilmeden saklanır.">
        <Input id="file" name="file" type="file" accept="image/png,image/jpeg,image/tiff,image/webp" required />
      </Field>
      <Button type="submit" disabled={pending}>
        {pending ? "Yükleniyor…" : "ORIGINAL olarak yükle"}
      </Button>
      <div className="w-full">
        <FormStatus state={state} />
      </div>
    </form>
  );
}
