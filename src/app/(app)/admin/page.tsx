import Link from "next/link";
import { sendMemberEmailAction } from "@/app/actions/accounts";
import { inviteMemberAction, removeMemberAction, updateMemberAction } from "@/app/actions/team";
import { ModuleCheckboxes, PermissionCheckboxes } from "@/components/clients/module-checkboxes";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Button, Card, CardHeader, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/access";
import { authStatuses } from "@/lib/auth/accounts";
import { inviteAvailable } from "@/lib/auth/invite";
import { requireUser } from "@/lib/auth/session";
import { backendMode } from "@/lib/config/env";
import { getActiveShop, listShops } from "@/lib/data/shops";
import { allowedModules, hasPermission, isModuleKey, isPermissionKey, MODULES, PERMISSIONS, ROLE_LABELS, ROLES, type ModuleKey, type PermissionKey, type Role } from "@/lib/domain/access";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isPlatformAdmin } from "@/lib/services/applications";

export const metadata = { title: "Yönetim" };

interface MemberRow {
  userId: string;
  email: string;
  role: Role;
  modules: ModuleKey[] | null;
  permissions: PermissionKey[];
  createdAt: string;
}

async function listMembers(workspaceId: string): Promise<MemberRow[] | { error: string }> {
  const sb = await createSupabaseServerClient();
  const q = (cols: string) => sb.from("workspace_members").select(`user_id, role, modules, created_at, users(display_name)${cols}`).eq("workspace_id", workspaceId).order("created_at");
  let { data, error } = await q(", permissions");
  // Yetki migration'ı (20261212000001) henüz uygulanmadıysa özel yetkiler boş görünür.
  if (error && /permissions/.test(error.message)) ({ data, error } = await q(""));
  if (error) return { error: error.message };
  type Row = { user_id: string; role: Role; modules: unknown; permissions?: unknown; created_at: string; users: { display_name?: string | null } | null };
  return ((data ?? []) as unknown as Row[]).map((r) => ({
    userId: r.user_id,
    email: r.users?.display_name ?? r.user_id,
    role: r.role,
    modules: Array.isArray(r.modules) ? (r.modules as string[]).filter(isModuleKey) : null,
    permissions: Array.isArray(r.permissions) ? (r.permissions as string[]).filter(isPermissionKey) : [],
    createdAt: r.created_at,
  }));
}

export default async function AdminPage() {
  await requireAdmin();
  const me = await requireUser();
  const [shop, shops] = await Promise.all([getActiveShop(), listShops()]);
  const local = backendMode() === "local";
  const members = local ? [] : await listMembers(shop.id);
  const canEmail = !local && inviteAvailable();
  const statuses = canEmail ? await authStatuses() : null;
  const platformAdmin = !local && (await isPlatformAdmin());

  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader
        title="Yönetim"
        description={`Ekip üyeleri ve modül yetkileri — ${shop.name}. Her mağazanın üyeleri ayrıdır; bir kişiyi birden fazla mağazaya aynı davetle ekleyebilirsiniz.`}
      />
      {platformAdmin && (
        <p className="text-sm text-muted">
          Ana panel yetkisi vermek ya da kendi mağazasını kuracak birini davet etmek için{" "}
          <Link className="text-teal underline" href="/ana-panel/kullanicilar">
            Kullanıcılar &amp; yetkiler
          </Link>{" "}
          sayfasını kullanın.
        </p>
      )}
      {local && (
        <Notice tone="amber" title="Yerel mod">
          Yerel (JSON) modda tek yönetici vardır. Ekip daveti ve yetkiler Supabase (canlı) ortamında çalışır.
        </Notice>
      )}
      {!local && !inviteAvailable() && (
        <Notice tone="amber" title="Davet için service role anahtarı gerekli">
          Vercel ortam değişkenlerine <code>SUPABASE_SERVICE_ROLE_KEY</code> eklenmeden davet e-postası gönderilemez. Var olan üyelerin yetkileri yine de
          düzenlenebilir.
        </Notice>
      )}
      <Notice tone="teal" title="Yetkiler nasıl çalışır?">
        <b>Rol</b> veritabanı düzeyinde yazma iznini belirler (İzleyici hiçbir şeyi değiştiremez). <b>Modüller</b> menüde ve adres çubuğunda hangi
        bölümlerin açılacağını belirler; yetkisiz bir sayfa “Erişim yok” ekranına yönlenir. Müşteri verisi ayrıca veritabanında da
        “Müşteriler” modülüne bağlıdır. <b>Özel yetkiler</b> (ör. Fiyat yönetimi) modüllerden ayrıdır ve yalnızca açıkça işaretlenen Düzenleyicilere verilir. Müşterilerin kendisi ekip üyesi değildir; onlara <b>Müşteriler</b> sayfasından portal girişi verilir.
      </Notice>

      {"error" in members ? (
        <Notice tone="burgundy" title="Üyeler okunamadı">
          {members.error}. Ekip migration&apos;ı (20261210000001) uygulanmamış olabilir.
        </Notice>
      ) : (
        !local && (
          <Card>
            <CardHeader title="Ekip üyeleri" description={`${members.length} kişi`} />
            <div className="divide-y divide-line" data-testid="team-members">
              {members.map((m) => (
                <details key={m.userId} className="px-5 py-3" data-member={m.email}>
                  <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium">{m.email}</span>
                    {m.userId === me.id && <Badge tone="teal">Siz</Badge>}
                    {statuses?.get(m.userId)?.pending && <Badge tone="amber">Davet bekliyor</Badge>}
                    <Badge tone={m.role === "OWNER" ? "gold" : "neutral"}>{ROLE_LABELS[m.role].split(" (")[0]}</Badge>
                    <span className="text-xs text-muted">
                      {m.role === "OWNER" || m.modules === null
                        ? "Tüm modüller"
                        : allowedModules(m)
                            .map((k) => MODULES.find((x) => x.key === k)!.label)
                            .join(", ")}
                    </span>
                    {PERMISSIONS.filter((p) => hasPermission(m, p.key)).map((p) => (
                      <Badge key={p.key} tone="teal">
                        {p.label}
                      </Badge>
                    ))}
                  </summary>
                  <div className="mt-3">
                    <ActionForm action={updateMemberAction.bind(null, m.userId)} submitLabel="Yetkileri kaydet" resetOnSuccess={false}>
                      <Field label="Rol" htmlFor={`role-${m.userId}`}>
                        <Select id={`role-${m.userId}`} name="role" defaultValue={m.role}>
                          {ROLES.map((r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r]}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <ModuleCheckboxes selected={m.modules} idPrefix={`mod-${m.userId}`} />
                      <PermissionCheckboxes selected={m.permissions} idPrefix={`perm-${m.userId}`} />
                    </ActionForm>
                    {canEmail && m.userId !== me.id && (
                      <div className="mt-4">
                        <ActionForm
                          action={sendMemberEmailAction.bind(null, m.userId)}
                          submitLabel={statuses?.get(m.userId)?.pending ? "Daveti yeniden gönder" : "Şifre yenileme e-postası gönder"}
                          variant="secondary"
                        >
                          {null}
                        </ActionForm>
                      </div>
                    )}
                    {m.userId !== me.id && (
                      <form action={removeMemberAction.bind(null, m.userId)} className="mt-3">
                        <Button variant="danger" className="text-xs">
                          Bu mağazadan çıkar
                        </Button>
                      </form>
                    )}
                  </div>
                </details>
              ))}
            </div>
          </Card>
        )
      )}

      {!local && (
        <Card>
          <CardHeader
            title="Mağazalarıma ekip üyesi ekle"
            description="Kişi seçtiğiniz mağazalarınıza üye olur ve sizin verinizle çalışır. Davet e-postası gider; zaten hesabı varsa doğrudan eklenir."
          />
          <div className="p-5">
            <ActionForm action={inviteMemberAction} submitLabel="Davet et">
              <Field label="E-posta" htmlFor="invite-email">
                <Input id="invite-email" name="email" type="email" required maxLength={254} placeholder="isim@ornek.com" />
              </Field>
              <Field label="Rol" htmlFor="invite-role">
                <Select id="invite-role" name="role" defaultValue="EDITOR">
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </Select>
              </Field>
              <fieldset className="md:col-span-full">
                <legend className="mb-1 block text-[13px] font-medium text-charcoal">Mağazalar</legend>
                <div className="flex flex-wrap gap-4">
                  {shops.map((s) => (
                    <label key={s.id} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" name="shopIds" value={s.id} defaultChecked={s.id === shop.id} />
                      {s.name}
                    </label>
                  ))}
                </div>
              </fieldset>
              <ModuleCheckboxes selected={["dashboard", "products", "listings"]} idPrefix="invite" />
              <PermissionCheckboxes selected={[]} idPrefix="invite-perm" />
            </ActionForm>
          </div>
        </Card>
      )}
    </div>
  );
}
