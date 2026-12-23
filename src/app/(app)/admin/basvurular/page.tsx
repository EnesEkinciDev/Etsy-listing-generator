import Link from "next/link";
import { approveApplicationAction, rejectApplicationAction } from "@/app/actions/applications";
import { switchShopAction } from "@/app/actions/shops";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, Notice, PageHeader, Textarea } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/access";
import { inviteAvailable } from "@/lib/auth/invite";
import { backendMode } from "@/lib/config/env";
import { getActiveShop, listShops } from "@/lib/data/shops";
import { APPLICATION_KIND_LABELS, APPLICATION_STATUS_LABELS, clientDraftFromApplication, type ClientApplication } from "@/lib/domain/client-applications";
import { isPlatformAdmin, listApplications } from "@/lib/services/applications";

export const metadata = { title: "Müşteri başvuruları" };

const fmt = (iso: string) => new Date(iso).toLocaleString("tr-TR", { dateStyle: "medium", timeStyle: "short" });

function Details({ a }: { a: ClientApplication }) {
  const rows: [string, React.ReactNode][] = [
    ["E-posta", <a key="e" className="text-teal underline" href={`mailto:${a.email}`}>{a.email}</a>],
    ["Telefon", a.phone ?? "—"],
    ["Etsy mağazası", a.etsyShopUrl ? <a key="u" className="text-teal underline" href={a.etsyShopUrl} target="_blank" rel="noreferrer noopener">{a.etsyShopName}</a> : a.etsyShopName],
    ["Aylık sipariş", a.monthlyOrders ?? "—"],
    ["Ürünler", a.products ?? "—"],
    ["Mesaj", a.message ?? "—"],
  ];
  return (
    <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[9rem_1fr]">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted">{k}</dt>
          <dd className="whitespace-pre-wrap break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export default async function ApplicationsPage({ searchParams }: PageProps<"/admin/basvurular">) {
  await requireAdmin();
  const sp = await searchParams;
  const flash = (v: unknown) => (typeof v === "string" ? v.slice(0, 500) : null);
  const okMsg = flash(sp.ok);
  const errMsg = flash(sp.hata);
  const [all, platformAdmin, shop, shops] = await Promise.all([listApplications(1000), isPlatformAdmin(), getActiveShop(), listShops()]);
  const pending = all.filter((a) => a.status === "PENDING");
  const done = all.filter((a) => a.status !== "PENDING").slice(0, 50);
  const canInvite = backendMode() === "supabase" && inviteAvailable();
  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title="Başvurular"
        description={
          <>
            Herkese açık{" "}
            <Link className="text-teal underline" href="/basvuru" target="_blank">
              /basvuru
            </Link>{" "}
            sayfasından gelen başvurular. Kayıt kapalıdır: kimse kendi kendine hesap açamaz. <b>Mağaza sahibi</b> onaylanınca davet alır ve
            girişte kendi mağazasını, kendi Etsy/API anahtarlarını kurar (sizin mağazalarınızı görmez). <b>Üretim müşterisi</b> onaylanınca “{shop.name}”
            mağazasında müşteri kaydı açılır ve portal daveti gider. Reddederseniz hiçbir hesap açılmaz.
          </>
        }
      />
      {okMsg && (
        <div role="status" data-testid="decision-ok">
          <Notice tone="green" title="Tamam">{okMsg}</Notice>
        </div>
      )}
      {errMsg && (
        <div role="alert">
          <Notice tone="burgundy" title="Dikkat">{errMsg}</Notice>
        </div>
      )}
      {!canInvite && (
        <Notice tone="amber" title="Portal daveti gönderilemez">
          {backendMode() === "supabase"
            ? "Davet için SUPABASE_SERVICE_ROLE_KEY sunucu ortam değişkeni gerekli."
            : "Yerel modda kullanıcı hesabı ve müşteri portalı yoktur. Üretim müşterisi onayı yalnızca müşteri kaydını açar."}
        </Notice>
      )}

      <Card>
        <CardHeader title="Bekleyen başvurular" description={`${pending.length} başvuru`} />
        {pending.length === 0 ? (
          <EmptyState title="Bekleyen başvuru yok">
            Başvuru bağlantısını potansiyel müşterilerinizle paylaşın: <code>{"<site adresi>"}/basvuru</code>
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line" data-testid="pending-applications">
            {pending.map((a) => {
              const draft = clientDraftFromApplication(a);
              const studio = a.kind === "STUDIO_USER";
              // Ana panel bütün mağazaların başvurularını listeler; müşteri kaydı başvurunun geldiği mağazada açılır.
              const otherShop = !studio && a.workspaceId && a.workspaceId !== shop.id ? shops.find((s) => s.id === a.workspaceId) : undefined;
              const owner = studio ? platformAdmin : !otherShop;
              return (
                <li key={a.id} className="space-y-4 p-5" data-application={a.email}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-lg font-semibold">
                      {a.contactName} <span className="font-normal text-muted">· {a.etsyShopName}</span>{" "}
                      <Badge tone={studio ? "teal" : "gold"}>{APPLICATION_KIND_LABELS[a.kind]}</Badge>
                    </p>
                    <p className="text-xs text-muted">{fmt(a.createdAt)}</p>
                  </div>
                  <Details a={a} />
                  {!owner && !otherShop && <p className="text-xs text-muted">Mağaza sahibi başvurularını yalnızca ana panel yetkisi olan hesap onaylar.</p>}
                  {otherShop && (
                    <form action={switchShopAction} className="flex flex-wrap items-center gap-3 text-sm">
                      <input type="hidden" name="shopId" value={otherShop.id} />
                      <input type="hidden" name="next" value="/admin/basvurular" />
                      <span>Bu başvuru “{otherShop.name}” mağazasına geldi; karar o mağaza açıkken verilir.</span>
                      <Button variant="secondary" className="text-xs">
                        {otherShop.name} mağazasına geç
                      </Button>
                    </form>
                  )}
                  {owner && (
                    <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
                      <div className="rounded-md border border-[#c9dfc6] bg-[#f5faf4] p-4">
                        <p className="mb-3 text-sm font-semibold">Onayla</p>
                        {studio ? (
                          <ActionForm action={approveApplicationAction.bind(null, a.id)} submitLabel="Onayla ve davet gönder" className="grid gap-3">
                            <p className="text-sm">
                              {a.email} adresine davet gider. Hiçbir mağazanıza eklenmez: girişte kendi mağazasını oluşturur ve kendi Etsy/API anahtarlarını
                              Ayarlar → Entegrasyonlar’dan girer.
                            </p>
                            <label className="flex items-center gap-2 text-sm">
                              <input type="checkbox" name="makeAdmin" className="accent-teal" />
                              Ana panel yetkisi ver (tüm mağazaları açar, ayarları ve kullanıcıları yönetir)
                            </label>
                            <Field label="İç not (isteğe bağlı)" htmlFor={`an-${a.id}`}>
                              <Input id={`an-${a.id}`} name="decisionNote" maxLength={1000} />
                            </Field>
                          </ActionForm>
                        ) : (
                          <ActionForm action={approveApplicationAction.bind(null, a.id)} submitLabel="Onayla ve müşteri kaydını aç" className="grid gap-3">
                            <Field label="Müşteri adı" htmlFor={`n-${a.id}`} hint={`“${shop.name}” mağazasında açılır; varsayılan Etsy mağaza adı.`}>
                              <Input id={`n-${a.id}`} name="name" required maxLength={120} defaultValue={draft.name} />
                            </Field>
                            <label className="flex items-center gap-2 text-sm">
                              <input type="checkbox" name="sendInvite" defaultChecked={canInvite} disabled={!canInvite} className="accent-teal" />
                              {a.email} adresine portal daveti gönder
                            </label>
                            <Field label="İç not (isteğe bağlı)" htmlFor={`an-${a.id}`}>
                              <Input id={`an-${a.id}`} name="decisionNote" maxLength={1000} />
                            </Field>
                          </ActionForm>
                        )}
                      </div>
                      <div className="rounded-md border border-[#e6c7cc] bg-[#fbf4f5] p-4">
                        <p className="mb-3 text-sm font-semibold">Reddet</p>
                        <ActionForm action={rejectApplicationAction.bind(null, a.id)} submitLabel="Reddet" variant="secondary" className="grid gap-3">
                          <Field label="Neden (yalnızca ekip görür)" htmlFor={`rn-${a.id}`}>
                            <Textarea id={`rn-${a.id}`} name="decisionNote" rows={2} maxLength={1000} />
                          </Field>
                        </ActionForm>
                        <p className="mt-2 text-xs text-muted">Başvurana otomatik e-posta gitmez; isterseniz kendiniz yazın.</p>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader title="Karara bağlananlar" description="Son 50 başvuru" />
        {done.length === 0 ? (
          <EmptyState title="Henüz karar verilmiş başvuru yok" />
        ) : (
          <table className="w-full text-sm" data-testid="decided-applications">
            <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
              <tr>
                <th className="px-4 py-2">Başvuran</th>
                <th className="px-4 py-2">Tür</th>
                <th className="px-4 py-2">Etsy mağazası</th>
                <th className="px-4 py-2">Durum</th>
                <th className="px-4 py-2">Karar</th>
                <th className="px-4 py-2">Not</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {done.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-2">
                    {a.contactName}
                    <p className="text-xs text-muted">{a.email}</p>
                  </td>
                  <td className="px-4 py-2 text-xs">{APPLICATION_KIND_LABELS[a.kind]}</td>
                  <td className="px-4 py-2">{a.etsyShopName}</td>
                  <td className="px-4 py-2">
                    <Badge tone={a.status === "APPROVED" ? "green" : "burgundy"}>{APPLICATION_STATUS_LABELS[a.status]}</Badge>
                    {a.clientId && (
                      <Link className="ml-2 text-xs text-teal underline" href={`/clients/${a.clientId}`}>
                        Müşteri
                      </Link>
                    )}
                  </td>
                  <td className="px-4 py-2 text-xs text-muted">{a.reviewedAt ? fmt(a.reviewedAt) : "—"}</td>
                  <td className="px-4 py-2 text-xs">{a.decisionNote ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
