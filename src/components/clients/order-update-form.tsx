import { deleteClientOrderAction, updateClientOrderAction } from "@/app/actions/clients";
import { OrderStatusSelect } from "@/components/clients/order-status-select";
import { ActionForm } from "@/components/settings-forms";
import { Button, Input } from "@/components/ui";
import type { ClientOrder } from "@/lib/domain/client-orders";

/** Ekip: sipariş satırının durum seçimi ile takip / not (ve yetkiliyse elle tutar) formu. */
export function OrderUpdateForm({ order: o, canPrice }: { order: ClientOrder; canPrice: boolean }) {
  return (
    <>
      <OrderStatusSelect orderId={o.id} status={o.status} />
      <details className="mt-2">
        <summary className="cursor-pointer text-xs text-teal">Takip kodu, not</summary>
        <div className="mt-2 w-64">
          <ActionForm action={updateClientOrderAction.bind(null, o.id)} submitLabel="Kaydet" resetOnSuccess={false} className="grid gap-2">
            <Input name="trackingCode" defaultValue={o.trackingCode ?? ""} placeholder="Takip kodu" maxLength={120} aria-label="Takip kodu" />
            <Input name="teamNote" defaultValue={o.teamNote ?? ""} placeholder="Not (müşteri görür)" maxLength={1000} aria-label="Not" />
            {canPrice && (
              <Input
                name="manualAmount"
                inputMode="decimal"
                defaultValue={o.priceManual && o.amountDue !== null ? String(o.amountDue) : ""}
                placeholder="Elle tutar (boş = fiyat listesi)"
                aria-label="Elle tutar"
              />
            )}
          </ActionForm>
          <form action={deleteClientOrderAction.bind(null, o.id)} className="mt-2">
            <Button variant="ghost" className="px-0 text-xs text-burgundy">
              Satırı sil
            </Button>
          </form>
        </div>
      </details>
    </>
  );
}
