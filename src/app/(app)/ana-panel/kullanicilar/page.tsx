import Link from "next/link";
import { createAccountLinkAction, sendAccountEmailAction, setAccountPasswordAction } from "@/app/actions/accounts";
import { invitePlatformUserAction, removeShopSetupAction, setMainAccessAction } from "@/app/actions/team";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Button, Card, CardHeader, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { authStatuses } from "@/lib/auth/accounts";
import { inviteAvailable } from "@/lib/auth/invite";
import { backendMode } from "@/lib/config/env";
import { ROLE_LABELS } from "@/lib/domain/access";
import { PANEL_LABELS, type Panel } from "@/lib/domain/panels";
import { requirePlatformAdmin } from "@/lib/services/applications";
import { listPlatformAccounts, type PlatformAccount } from "@/lib/services/platform";

export const metadata = { title: "Kullanıcılar & yetkiler" };

const PANEL_TONES: Record<Panel, "gold" | "teal" | "green" | "neutral" | "amber"> = { MAIN: "gold", SHOP: "teal", PORTAL: "green", SETUP: "neutral", NONE: "amber" };

const reach = (a: PlatformAccount) =>
  [
    ...a.shops.map((s) => `${s.name} (${ROLE_LABELS[s.role].split(" (")[0]})`),
    ...a.clients.map((c) => `${c} (müşteri)`),
  ].join(", ") || (a.panel === "SETUP" ? "Henüz mağazasını kurmadı" : "—");

/** Ana panel: hangi e-postanın girişte hangi paneli gördüğü ve ana panel yetkisi. */
export default async function PlatformUsersPage() {
  await requirePlatformAdmin();
  const accounts = (await listPlatformAccounts()) ?? [];
  const local = backendMode() === "local";
  const canManage = !local && inviteAvailable();
  const statuses = canManage ? await authStatuses() : null;
  return (
    <div className="space-y-6">
      <PageHeader
        title="Kullanıcılar & yetkiler"
        description="Herkes aynı adresten giriş yapar; açılan panel e-postaya tanımlı yetkiye göre belirlenir. Ana panel yetkisi olan ajansın tamamını ve ana ayarları yönetir, diğerleri kendi kullanıcı panelinde kalır."
      />
      {local && (
        <Notice tone="amber" title="Yerel mod">
          Yerel (JSON) modda tek yönetici vardır. Davet ve yetki değişikliği Supabase (canlı) ortamında çalışır.
        </Notice>
      )}
      {!local && !inviteAvailable() && (
        <Notice tone="amber" title="Davet gönderilemez">
          Sunucuda <code>SUPABASE_SERVICE_ROLE_KEY</code> tanımlı değil. Var olan hesapların yetkisi yine de değiştirilebilir.
        </Notice>
      )}
      <Card>
        <CardHeader title="Hesaplar" description={`${accounts.length} hesap`} />
        <div className="divide-y divide-line" data-testid="platform-accounts">
          {accounts.map((a) => {
            const status = statuses?.get(a.userId);
            const editable = !local && !a.isMe;
            const summary = (
              <>
                <span className="font-medium">{a.email}</span>
                {a.isMe && <Badge>Siz</Badge>}
                <Badge tone={PANEL_TONES[a.panel]}>{PANEL_LABELS[a.panel]}</Badge>
                {status?.pending && <Badge tone="amber">Davet bekliyor</Badge>}
                <span className="text-xs text-muted">{reach(a)}</span>
              </>
            );
            if (!editable) {
              return (
                <div key={a.userId} className="flex flex-wrap items-center gap-2 px-5 py-3 text-sm" data-account={a.email}>
                  {summary}
                  {!local && a.isMe && (
                    <Link className="text-xs text-teal underline" href="/sifre-belirle">
                      Şifremi değiştir
                    </Link>
                  )}
                </div>
              );
            }
            return (
              <details key={a.userId} className="px-5 py-3" data-account={a.email}>
                <summary className="cursor-pointer text-sm">
                  <span className="inline-flex flex-wrap items-center gap-2 align-middle">{summary}</span>
                </summary>
                <div className="mt-3 max-w-2xl space-y-3 text-sm">
                  {canManage && (
                    <section className="space-y-4 border-b border-line pb-4" aria-label="Giriş ve şifre" data-testid="account-access">
                      <p className="text-muted">
                        {status?.pending
                          ? "Bu kişi davetini henüz kabul etmedi. E-postadaki bağlantı kısa sürede geçersiz olur; yenisini gönderin ya da bağlantıyı kendiniz iletin."
                          : "Şifresini unuttuysa e-posta gönderin, bağlantıyı kendiniz iletin ya da yeni bir şifre verin."}
                      </p>
                      <ActionForm
                        action={sendAccountEmailAction.bind(null, a.userId)}
                        submitLabel={!status ? "Davet / şifre e-postası gönder" : status.pending ? "Daveti yeniden gönder" : "Şifre yenileme e-postası gönder"}
                        variant="secondary"
                        className="grid gap-3"
                      >
                        {null}
                      </ActionForm>
                      <ActionForm action={createAccountLinkAction.bind(null, a.userId)} submitLabel="Bağlantı oluştur" variant="secondary" className="grid gap-3">
                        {null}
                      </ActionForm>
                      <ActionForm action={setAccountPasswordAction.bind(null, a.userId)} submitLabel="Yeni şifreyi kaydet" variant="secondary" className="grid gap-3">
                        <Field label="Yeni şifre" htmlFor={`pw-${a.userId}`} hint="En az 12 karakter. Kaydedince kişinin açık oturumları kapanır.">
                          <Input id={`pw-${a.userId}`} name="password" type="text" autoComplete="off" spellCheck={false} minLength={12} maxLength={72} required />
                        </Field>
                      </ActionForm>
                    </section>
                  )}
                  {a.panel === "MAIN" ? (
                    <ActionForm action={setMainAccessAction.bind(null, a.userId)} submitLabel="Ana panel yetkisini kaldır" variant="secondary" resetOnSuccess={false} className="grid gap-3">
                      <input type="hidden" name="op" value="revoke" />
                      <p>Hesap kapanmaz. Kendi mağazaları varsa kullanıcı paneliyle devam eder.</p>
                    </ActionForm>
                  ) : a.canReceiveMain ? (
                    <ActionForm action={setMainAccessAction.bind(null, a.userId)} submitLabel="Ana panel yetkisi ver" resetOnSuccess={false} className="grid gap-3">
                      <input type="hidden" name="op" value="grant" />
                      <label className="flex items-start gap-2">
                        <input type="checkbox" name="confirm" className="mt-1 accent-teal" />
                        <span>Bu kişi bütün müşteri mağazalarını sahip yetkisiyle açabilecek, ana ayarları ve kullanıcı yetkilerini değiştirebilecek.</span>
                      </label>
                    </ActionForm>
                  ) : (
                    <p className="text-muted">Üretim müşterisi hesabı yalnızca kendi portalını görür. Aynı kişiye ana panel yetkisi için ayrı bir e-posta davet edin.</p>
                  )}
                  {a.panel !== "MAIN" && a.canCreateShop && (
                    <form action={removeShopSetupAction.bind(null, a.userId)}>
                      <Button variant="ghost" className="-ml-3.5 text-xs text-burgundy" title="Açtığı mağazalar kalır.">
                        Yeni mağaza kurma iznini kaldır
                      </Button>
                    </form>
                  )}
                </div>
              </details>
            );
          })}
        </div>
      </Card>
      {!local && (
        <Card>
          <CardHeader title="Yeni kullanıcı davet et" description="Davet e-postayla gider; kişi şifresini kendisi belirler." />
          <div className="p-5">
            <ActionForm action={invitePlatformUserAction} submitLabel="Davet gönder">
              <Field label="E-posta" htmlFor="platform-email">
                <Input id="platform-email" name="email" type="email" required maxLength={254} placeholder="isim@ornek.com" />
              </Field>
              <Field label="Göreceği panel" htmlFor="platform-panel" hint="Bir mağazanıza ekip üyesi eklemek için o mağazanın Ayarlar → Mağaza ekibi sayfasını kullanın.">
                <Select id="platform-panel" name="panel" defaultValue="USER">
                  <option value="USER">Kullanıcı paneli: kendi mağazasını kurar</option>
                  <option value="MAIN">Ana panel: bütün mağazalar ve ayarlar</option>
                </Select>
              </Field>
            </ActionForm>
          </div>
        </Card>
      )}
    </div>
  );
}
