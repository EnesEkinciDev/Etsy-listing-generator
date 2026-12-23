import { switchShopAction } from "@/app/actions/shops";
import { Badge, Button } from "@/components/ui";
import { BUSINESS_TYPE_LABELS } from "@/lib/domain/shops";
import type { PlatformShop } from "@/lib/services/platform";

/** Mağaza listesi ve tek tıkla panele giriş (ana panel sayfaları). */
export function ShopTable({ rows, activeId }: { rows: PlatformShop[]; activeId: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" data-testid="platform-shops">
        <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
          <tr>
            <th className="px-5 py-2">Mağaza</th>
            <th className="px-5 py-2">İş modeli</th>
            <th className="px-5 py-2">Sahip</th>
            <th className="px-5 py-2 text-right">Ürün</th>
            <th className="px-5 py-2 text-right">Müşteri</th>
            <th className="px-5 py-2 text-right">Açık sipariş</th>
            <th className="px-5 py-2">Açıldı</th>
            <th className="px-5 py-2" />
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((s) => (
            <tr key={s.id}>
              <td className="px-5 py-2 font-medium">
                {s.name} {s.id === activeId && <Badge tone="teal">Şu an seçili</Badge>}
              </td>
              <td className="px-5 py-2 text-xs text-muted">{BUSINESS_TYPE_LABELS[s.businessType]}</td>
              <td className="px-5 py-2 text-xs">{s.owners.join(", ") || "—"}</td>
              <td className="px-5 py-2 text-right">{s.productCount ?? "—"}</td>
              <td className="px-5 py-2 text-right">{s.clientCount ?? "—"}</td>
              <td className="px-5 py-2 text-right">{s.openOrderCount ?? "—"}</td>
              <td className="px-5 py-2 text-xs text-muted">{s.createdAt && new Date(s.createdAt).getTime() > 0 ? new Date(s.createdAt).toLocaleDateString("tr-TR") : "—"}</td>
              <td className="px-5 py-2 text-right">
                <form action={switchShopAction}>
                  <input type="hidden" name="shopId" value={s.id} />
                  <Button variant="secondary" className="whitespace-nowrap text-xs">
                    Paneli aç
                  </Button>
                </form>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
