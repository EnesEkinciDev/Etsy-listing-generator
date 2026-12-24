"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/access";
import { inviteOrFindUser } from "@/lib/auth/invite";
import { grantStudioAccess } from "@/lib/auth/portal-access";
import { isPlatformAdmin } from "@/lib/services/applications";
import { listPlatformAccounts } from "@/lib/services/platform";
import { requireUser } from "@/lib/auth/session";
import { backendMode } from "@/lib/config/env";
import { audit } from "@/lib/data";
import { listShops } from "@/lib/data/shops";
import { existingAccountNote } from "@/lib/domain/account-access";
import { normalizeModules, normalizePermissions, ROLES } from "@/lib/domain/access";
import { formObject, zodFieldErrors } from "@/lib/forms";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ActionState } from "./products";

const asArray = (v: unknown) => (Array.isArray(v) ? v : typeof v === "string" ? [v] : []);

const inviteSchema = z.object({
  email: z.email("Geçerli bir e-posta girin.").max(254).transform((v) => v.trim().toLowerCase()),
  role: z.enum(ROLES, { error: "Rol seçin." }),
  modules: z.preprocess(asArray, z.array(z.string()).max(30)),
  permissions: z.preprocess(asArray, z.array(z.string()).max(10)),
  shopIds: z.preprocess(asArray, z.array(z.uuid()).min(1, "En az bir mağaza seçin.").max(20)),
});

/** Sahip: ekibe kullanıcı davet eder (veya var olan hesabı ekler) ve modül yetkilerini atar. */
export async function inviteMemberAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  if (backendMode() !== "supabase") return { error: "Ekip yönetimi yalnızca Supabase modunda çalışır (yerel mod tek yöneticilidir)." };
  const p = inviteSchema.safeParse(formObject(fd));
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const v = p.data;
  const modules = v.role === "OWNER" ? null : normalizeModules(v.modules);
  const permissions = v.role === "EDITOR" ? normalizePermissions(v.permissions) : [];
  if (modules && modules.length === 0) return { error: "En az bir modül seçin.", fieldErrors: { modules: "En az bir modül seçin." } };
  const me = await requireUser();
  const shops = await listShops();
  const targets = v.shopIds.filter((id) => shops.some((s) => s.id === id));
  if (targets.length === 0) return { error: "Seçilen mağazalara erişiminiz yok." };

  let invited;
  try {
    invited = await inviteOrFindUser(v.email);
  } catch (e) {
    return { error: (e as Error).message };
  }
  if (invited.userId === me.id) return { error: "Kendinizi davet edemezsiniz." };
  const sb = await createSupabaseServerClient();
  const { error } = await sb
    .from("workspace_members")
    .upsert(targets.map((ws) => ({ workspace_id: ws, user_id: invited.userId, role: v.role, modules, permissions })), { onConflict: "workspace_id,user_id" });
  if (error) return { error: `Üyelik kaydedilemedi (yalnızca mağaza sahibi ekleyebilir): ${error.message}` };
  await audit("team.invite", "user", invited.userId, { email: v.email, role: v.role, modules, permissions, shops: targets.length, emailSent: invited.invited });
  revalidatePath("/admin");
  return {
    ok: invited.invited
      ? `${v.email} adresine davet e-postası gönderildi. Bağlantıyla şifresini belirleyip giriş yapacak.`
      : `Ekibe eklendi. ${existingAccountNote(v.email, invited)}`,
  };
}

const updateSchema = z.object({
  role: z.enum(ROLES, { error: "Rol seçin." }),
  modules: z.preprocess(asArray, z.array(z.string()).max(30)),
  permissions: z.preprocess(asArray, z.array(z.string()).max(10)),
});

/** Sahip: etkin mağazadaki bir üyenin rolünü / modüllerini değiştirir. */
export async function updateMemberAction(userId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const access = await requireAdmin();
  if (backendMode() !== "supabase") return { error: "Ekip yönetimi yalnızca Supabase modunda çalışır." };
  if (!z.uuid().safeParse(userId).success) return { error: "Geçersiz kullanıcı." };
  const p = updateSchema.safeParse(formObject(fd));
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const modules = p.data.role === "OWNER" ? null : normalizeModules(p.data.modules);
  // Sahip her şeye zaten sahiptir; izleyici yazamaz → özel yetkiler yalnızca düzenleyicide saklanır.
  const permissions = p.data.role === "EDITOR" ? normalizePermissions(p.data.permissions) : [];
  if (modules && modules.length === 0) return { error: "En az bir modül seçin." };
  const sb = await createSupabaseServerClient();
  const { data, error } = await sb
    .from("workspace_members")
    .update({ role: p.data.role, modules, permissions })
    .eq("workspace_id", access.workspaceId)
    .eq("user_id", userId)
    .select("user_id");
  if (error) return { error: /en az bir sahip/.test(error.message) ? "Mağazada en az bir sahip kalmalı." : `Kaydedilemedi: ${error.message}` };
  if (!data?.length) return { error: "Üye bulunamadı." };
  await audit("team.update", "user", userId, { role: p.data.role, modules, permissions });
  revalidatePath("/admin");
  return { ok: "Yetkiler güncellendi." };
}

/** Sahip: üyeyi etkin mağazadan çıkarır (hesap silinmez). */
export async function removeMemberAction(userId: string): Promise<void> {
  const access = await requireAdmin();
  if (backendMode() !== "supabase") return;
  if (!z.uuid().safeParse(userId).success) return;
  const me = await requireUser();
  if (me.id === userId) return;
  const sb = await createSupabaseServerClient();
  const { error } = await sb.from("workspace_members").delete().eq("workspace_id", access.workspaceId).eq("user_id", userId);
  if (error) throw new Error(/en az bir sahip/.test(error.message) ? "Mağazada en az bir sahip kalmalı." : `Çıkarılamadı: ${error.message}`);
  await audit("team.remove", "user", userId);
  revalidatePath("/admin");
}

const NOT_MAIN = "Bu işlem yalnızca ana panel yetkisi olan hesaplara açıktır.";

const platformInviteSchema = z.object({
  email: z.email("Geçerli bir e-posta girin.").max(254).transform((v) => v.trim().toLowerCase()),
  panel: z.enum(["USER", "MAIN"], { error: "Panel seçin." }),
});

/**
 * Ana panel: e-postayı HİÇBİR mağazaya eklemeden davet eder ve göreceği paneli tanımlar.
 * USER → girişte kendi mağazasını kurar (/kurulum); MAIN → ana panel açılır.
 */
export async function invitePlatformUserAction(_: ActionState, fd: FormData): Promise<ActionState> {
  if (!(await isPlatformAdmin())) return { error: NOT_MAIN };
  if (backendMode() !== "supabase") return { error: "Kullanıcı daveti yalnızca Supabase modunda çalışır (yerel mod tek yöneticilidir)." };
  const p = platformInviteSchema.safeParse(formObject(fd));
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const me = await requireUser();
  const main = p.data.panel === "MAIN";
  let r;
  try {
    r = await grantStudioAccess(p.data.email, { isAdmin: main, invitedBy: me.id });
  } catch (e) {
    return { error: (e as Error).message };
  }
  await audit("platform.invite", "user", r.userId, { email: p.data.email, admin: main, emailSent: r.invited });
  revalidatePath("/ana-panel/kullanicilar");
  const next = main ? "girişte ana paneli görecek" : "girişte kendi mağazasını kuracak ve kullanıcı paneliyle devam edecek";
  return {
    ok: r.invited
      ? `${p.data.email} adresine davet gönderildi. Şifresini belirleyip ${next}.`
      : `Yetkisi kaydedildi. ${existingAccountNote(p.data.email, r)}`,
  };
}

const mainAccessSchema = z.object({
  op: z.enum(["grant", "revoke"]),
  confirm: z.preprocess((v) => v === "on", z.boolean()),
});

/** Ana panel: var olan bir hesaba ana panel yetkisi verir ya da kaldırır. Mağaza üyeliklerine dokunmaz. */
export async function setMainAccessAction(userId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  if (!(await isPlatformAdmin())) return { error: NOT_MAIN };
  if (backendMode() !== "supabase") return { error: "Yetkiler yalnızca Supabase modunda değiştirilir." };
  if (!z.uuid().safeParse(userId).success) return { error: "Geçersiz kullanıcı." };
  const p = mainAccessSchema.safeParse(formObject(fd));
  if (!p.success) return { error: "Geçersiz işlem." };
  if ((await requireUser()).id === userId) return { error: "Kendi ana panel yetkinizi değiştiremezsiniz." };
  const account = (await listPlatformAccounts())?.find((a) => a.userId === userId);
  if (!account) return { error: "Hesap bulunamadı." };
  const grant = p.data.op === "grant";
  if (grant && !p.data.confirm) return { error: "Onay kutusunu işaretleyin." };
  if (grant && !account.canReceiveMain) return { error: "Bu hesap üretim müşterisine ait. Ana panel için ayrı bir e-posta davet edin." };

  const sb = await createSupabaseServerClient();
  const updated = await sb.from("platform_accounts").update({ is_admin: grant }).eq("user_id", userId).select("user_id");
  let error = updated.error;
  if (!error && !updated.data?.length) {
    if (!grant) return { error: "Hesabın ana panel yetkisi bulunamadı." };
    // Yalnızca mağaza üyesi olan hesabın platform kaydı yoktur.
    ({ error } = await sb.from("platform_accounts").insert({ user_id: userId, email: account.email, is_admin: true }));
  }
  if (error) return { error: `Kaydedilemedi: ${error.message}` };
  await audit("platform.update", "user", userId, { op: grant ? "admin" : "user", email: account.email });
  revalidatePath("/ana-panel", "layout");
  return { ok: grant ? `${account.email} artık ana paneli görür.` : `${account.email} artık yalnızca kullanıcı panelini görür.` };
}

/** Ana panel: hesabın yeni mağaza kurma iznini kaldırır (açtığı mağazalar kalır). */
export async function removeShopSetupAction(userId: string): Promise<void> {
  if (!(await isPlatformAdmin())) throw new Error(NOT_MAIN);
  if (backendMode() !== "supabase" || !z.uuid().safeParse(userId).success) return;
  const sb = await createSupabaseServerClient();
  const { error } = await sb.from("platform_accounts").delete().eq("user_id", userId).eq("is_admin", false);
  if (error) throw new Error(error.message);
  await audit("platform.update", "user", userId, { op: "remove" });
  revalidatePath("/ana-panel/kullanicilar");
}
