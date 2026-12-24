"use client";
import { useOptimistic, useState, useTransition } from "react";
import { setClientOrderStatusAction } from "@/app/actions/clients";
import type { ActionState } from "@/app/actions/products";
import { FormStatus } from "@/components/form-status";
import { Select } from "@/components/ui";
import { CLIENT_ORDER_STATUS_LABELS, CLIENT_ORDER_STATUSES, type ClientOrderStatus } from "@/lib/domain/client-orders";

/** Ekip: seçildiği anda kaydedilen sipariş durumu. Hata olursa eski duruma döner. */
export function OrderStatusSelect({ orderId, status }: { orderId: string; status: ClientOrderStatus }) {
  const [shown, setShown] = useOptimistic(status);
  const [result, setResult] = useState<ActionState>({});
  const [pending, startTransition] = useTransition();
  const change = (next: ClientOrderStatus) =>
    startTransition(async () => {
      setShown(next);
      let r: ActionState;
      try {
        r = await setClientOrderStatusAction(orderId, next);
      } catch {
        r = { error: "Durum kaydedilemedi. Bağlantınızı kontrol edip yeniden deneyin." };
      }
      startTransition(() => setResult(r));
    });
  return (
    <div className="w-40">
      <Select name="status" aria-label="Durum" className="py-1.5" value={shown} disabled={pending} onChange={(e) => change(e.target.value as ClientOrderStatus)}>
        {CLIENT_ORDER_STATUSES.map((s) => (
          <option key={s} value={s}>
            {CLIENT_ORDER_STATUS_LABELS[s]}
          </option>
        ))}
      </Select>
      {pending ? <p className="mt-1 text-xs text-muted">Kaydediliyor…</p> : <FormStatus state={result} />}
    </div>
  );
}
