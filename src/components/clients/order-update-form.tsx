import { deleteClientOrderAction, updateClientOrderAction } from "@/app/actions/clients";
import { ActionForm } from "@/components/settings-forms";
import { Button, Input, Select } from "@/components/ui";
import { CLIENT_ORDER_STATUS_LABELS, CLIENT_ORDER_STATUSES, type ClientOrder } from "@/lib/domain/client-orders";

/** Ekip: sipariş satırının durum / takip / not (ve yetkiliyse elle tutar) formu. */
export function OrderUpdateForm({ order: o, canPrice }: { order: ClientOrder; canPrice: boolean }) {
  return (
    <details>
      <summary className="cursor-pointer text-xs text-teal">Güncelle</summary>
      <div className="mt-2 w-64">
        <ActionForm action={updateClientOrderAction.bind(null, o.id)} submitLabel="Kaydet" resetOnSuccess={false} className="grid gap-2">
          <Select name="status" defaultValue={o.status} aria-label="Durum">
            {CLIENT_ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {CLIENT_ORDER_STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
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
  );
}
