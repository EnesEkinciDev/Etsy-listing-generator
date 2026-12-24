import Link from "next/link";
import { notFound } from "next/navigation";
import {
  importClientOrdersAction,
  inviteClientUserAction,
  removeClientUserAction,
  repriceClientOrdersAction,
  saveClientEarningAction,
  updateClientAction,
} from "@/app/actions/clients";
import { EarningFields, currentMonth } from "@/components/clients/earning-fields";
import { EtsyExportGuide } from "@/components/clients/etsy-export-guide";
import { OrderUploadForm } from "@/components/clients/order-upload-form";
import { OrderUpdateForm } from "@/components/clients/order-update-form";
import { PriceRulesCard } from "@/components/clients/price-rules";
import { EarningsTable, MonthlySummaryCard, OrderStats, OrdersTable } from "@/components/clients/tables";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Button, Card, CardHeader, Field, Input, Notice, PageHeader, Textarea } from "@/components/ui";
import { getMemberAccess, requireModule } from "@/lib/auth/access";
import { sendClientUserEmailAction } from "@/app/actions/accounts";
import { authStatuses } from "@/lib/auth/accounts";
import { inviteAvailable } from "@/lib/auth/invite";
import { backendMode } from "@/lib/config/env";
import { getRepository } from "@/lib/data";
import { hasPermission, isAdmin } from "@/lib/domain/access";
import { formatMonth } from "@/lib/domain/client-orders";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata = { title: "Müşteri" };

async function portalUsers(clientId: string) {
  if (backendMode() !== "supabase") return [];
  const sb = await createSupabaseServerClient();
  const { data } = await sb.from("client_users").select("user_id, email, created_at").eq("client_id", clientId).order("created_at");
  return (data ?? []).map((r) => ({ userId: r.user_id as string, email: (r.email as string | null) ?? (r.user_id as string) }));
}

export default async function ClientDetailPage({ params, searchParams }: PageProps<"/clients/[id]">) {
  await requireModule("clients");
  const { id } = await params;
  const repo = await getRepository();
  const client = await repo.get("figureClients", id);
  if (!client) notFound();
  const [orders, earnings, users, access, ownRules, sizes] = await Promise.all([
    repo.list("clientOrders", { where: { clientId: id }, limit: 100_000 }),
    repo.list("clientEarnings", { where: { clientId: id } }),
    portalUsers(id),
    getMemberAccess(),
    repo.list("clientPriceRules", { where: { clientId: id }, limit: 10_000 }),
    repo.listSizes(),
  ]);
  const figureSizes = sizes.filter((s) => s.kind === "FIGURE_HEIGHT");
  const sizeLabels = Object.fromEntries(figureSizes.map((s) => [s.id, s.label]));
  orders.sort((a, b) => (b.saleDate ?? "").localeCompare(a.saleDate ?? ""));
  const q = (await searchParams).month;
  const month = typeof q === "string" && /^\d{4}-\d{2}$/.test(q) ? q : currentMonth();
  const existing = earnings.find((e) => e.periodMonth.startsWith(month)) ?? null;
  const owner = isAdmin(access);
  const statuses = owner && backendMode() === "supabase" ? await authStatuses() : null;
  const canPrice = hasPermission(access, "price-management");

  return (
    <div className="max-w-7xl space-y-6">
      <PageHeader
        title={client.name}
        description={
          <>
            <Link className="text-teal underline" href="/clients">
              Müşteriler
            </Link>{" "}
            · {client.etsyShopName ? `Etsy: ${client.etsyShopName}` : "Etsy mağazası girilmedi"}
          </>
        }
      />
      <OrderStats orders={orders} />

      <Card>
        <CardHeader
          title="Siparişler"
          description={`${orders.length} satır · durum, takip kodu ve ödenecek tutar müşterinin portalında görünür`}
          action={
            <ActionForm action={repriceClientOrdersAction.bind(null, id)} submitLabel="Fiyatları yeniden uygula" variant="secondary" className="flex flex-col items-end gap-1">
              <span className="sr-only">Fiyat listesini mevcut siparişlere uygula</span>
            </ActionForm>
          }
        />
        <OrdersTable
          orders={orders}
          showAddress
          emptyText="Müşteri portalından dosya yüklendiğinde ya da aşağıdan siz yüklediğinizde burada görünür."
          sizeLabels={sizeLabels}
          renderActions={(o) => <OrderUpdateForm order={o} canPrice={canPrice} />}
        />
      </Card>

      <PriceRulesCard
        clientId={id}
        rules={ownRules}
        sizes={figureSizes.filter((s) => s.active).map((s) => ({ id: s.id, label: s.label }))}
        canEdit={canPrice}
        title="Bu müşteriye özel fiyatlar"
        description="Varsayılan fiyat listesinin önüne geçer. Ekledikten sonra mevcut siparişler için “Fiyatları yeniden uygula”ya basın (elle girilen, kargolanan ve iptal satırlar değişmez)."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Müşteri adına dosya yükle" description="Etsy Order Items / Orders CSV'si veya .xlsx. Var olan satırlar atlanır." />
          <div className="p-5">
            <OrderUploadForm action={importClientOrdersAction.bind(null, id)} />
          </div>
        </Card>
        <MonthlySummaryCard orders={orders} />
      </div>

      <Card>
        <CardHeader title="Aylık kazançlar" description="Müşteri kendi rakamlarını portaldan girer; üretim payını ekip girer." />
        <EarningsTable earnings={earnings} showTeamFields />
        <div className="border-t border-line p-5">
          <p className="mb-3 text-sm font-medium">
            {existing ? `${formatMonth(existing.periodMonth)} — düzenle` : "Ay ekle"}
            {earnings.length > 0 && (
              <span className="ml-2 text-xs font-normal text-muted">
                Düzenle:{" "}
                {earnings.map((e) => (
                  <Link key={e.id} className="mr-2 text-teal underline" href={`/clients/${id}?month=${e.periodMonth.slice(0, 7)}`}>
                    {e.periodMonth.slice(0, 7)}
                  </Link>
                ))}
              </span>
            )}
          </p>
          <ActionForm key={month} action={saveClientEarningAction.bind(null, id)} resetOnSuccess={false} className="grid gap-4 md:grid-cols-3">
            <EarningFields team defaults={existing} month={month} />
          </ActionForm>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Portal girişi" description="Müşteri bu e-postayla giriş yapar ve yalnızca kendi siparişlerini/kazançlarını görür." />
          <div className="space-y-4 p-5">
            {users.length === 0 ? (
              <p className="text-sm text-muted">Henüz portal kullanıcısı yok.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {users.map((u) => (
                  <li key={u.userId} className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {u.email} {statuses?.get(u.userId)?.pending && <Badge tone="amber">Davet bekliyor</Badge>}
                    </span>
                    {owner && inviteAvailable() && (
                      <ActionForm
                        action={sendClientUserEmailAction.bind(null, id, u.userId)}
                        submitLabel={statuses?.get(u.userId)?.pending ? "Daveti yeniden gönder" : "Şifre yenileme e-postası gönder"}
                        variant="secondary"
                        className="grid gap-2"
                      >
                        {null}
                      </ActionForm>
                    )}
                    {owner && (
                      <form action={removeClientUserAction.bind(null, id, u.userId)}>
                        <Button variant="ghost" className="text-xs text-burgundy">
                          Erişimi kaldır
                        </Button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {backendMode() !== "supabase" ? (
              <Notice tone="amber" title="Yerel mod">Portal girişleri yalnızca Supabase (canlı) ortamında verilir.</Notice>
            ) : !owner ? (
              <p className="text-xs text-muted">Portal girişini yalnızca mağaza sahibi verebilir.</p>
            ) : !inviteAvailable() ? (
              <Notice tone="amber" title="Service role anahtarı gerekli">Davet için SUPABASE_SERVICE_ROLE_KEY sunucu ortam değişkeni gerekli.</Notice>
            ) : (
              <ActionForm action={inviteClientUserAction.bind(null, id)} submitLabel="Portal daveti gönder" className="grid gap-3">
                <Field label="Müşterinin e-postası" htmlFor="portal-email">
                  <Input id="portal-email" name="email" type="email" required maxLength={254} defaultValue={users.length ? "" : (client.contactEmail ?? "")} />
                </Field>
              </ActionForm>
            )}
          </div>
        </Card>
        <Card>
          <CardHeader title="Müşteri bilgileri" />
          <div className="p-5">
            <ActionForm action={updateClientAction.bind(null, id)} resetOnSuccess={false}>
              <Field label="Müşteri adı" htmlFor="c-name">
                <Input id="c-name" name="name" required maxLength={120} defaultValue={client.name} />
              </Field>
              <Field label="İletişim e-postası" htmlFor="c-email">
                <Input id="c-email" name="contactEmail" type="email" maxLength={254} defaultValue={client.contactEmail ?? ""} />
              </Field>
              <Field label="Etsy mağaza adı" htmlFor="c-shop">
                <Input id="c-shop" name="etsyShopName" maxLength={120} defaultValue={client.etsyShopName ?? ""} />
              </Field>
              <Field label="Etsy mağaza linki" htmlFor="c-url">
                <Input id="c-url" name="etsyShopUrl" maxLength={300} defaultValue={client.etsyShopUrl ?? ""} placeholder="etsy.com/shop/MagazaAdi" />
              </Field>
              <Field label="Yetkili kişi" htmlFor="c-contact">
                <Input id="c-contact" name="contactName" maxLength={120} defaultValue={client.contactName ?? ""} />
              </Field>
              <Field label="Telefon" htmlFor="c-phone">
                <Input id="c-phone" name="phone" maxLength={40} defaultValue={client.phone ?? ""} />
              </Field>
              <Field label="Not" htmlFor="c-notes">
                <Textarea id="c-notes" name="notes" rows={2} maxLength={2000} defaultValue={client.notes ?? ""} />
              </Field>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="active" defaultChecked={client.active} /> Aktif
              </label>
            </ActionForm>
          </div>
        </Card>
      </div>

      <details>
        <summary className="cursor-pointer text-sm text-teal">Müşteriye gösterilen “dosyayı nereden alırım?” rehberi</summary>
        <div className="mt-4">
          <EtsyExportGuide templateHref="/portal/template" />
        </div>
      </details>
    </div>
  );
}
