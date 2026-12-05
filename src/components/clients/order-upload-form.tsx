"use client";
import { useActionState } from "react";
import type { ActionState } from "@/app/actions/products";
import { FormStatus } from "@/components/form-status";
import { Button, Input } from "@/components/ui";

/** Etsy sipariş dosyası yükleme: CSV veya Excel (.xlsx). */
export function OrderUploadForm({ action }: { action: (s: ActionState, f: FormData) => Promise<ActionState> }) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3" data-testid="order-upload">
      <Input
        name="file"
        type="file"
        required
        accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        aria-label="Sipariş dosyası (CSV veya Excel)"
      />
      <Button type="submit" disabled={pending}>
        {pending ? "Yükleniyor…" : "Siparişleri yükle"}
      </Button>
      <FormStatus state={state} />
    </form>
  );
}
