"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/access";
import { inviteOrFindUser } from "@/lib/auth/invite";
import { grantStudioAccess } from "@/lib/auth/portal-access";
import { isPlatformAdmin } from "@/lib/services/applications";
import { requireUser } from "@/lib/auth/session";
import { backendMode } from "@/lib/config/env";
import { audit } from "@/lib/data";
import { listShops } from "@/lib/data/shops";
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
      : `${v.email} zaten kayıtlı; ekibe eklendi. Mevcut şifresiyle giriş yapabilir.`,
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

const studioInviteSchema = z.object({
  email: z.email("Geçerli bir e-posta girin.").max(254).transform((v) => v.trim().toLowerCase()),
  makeAdmin: z.preprocess((v) => v === "on", z.boolean()),
});

/**
 * Platform yöneticisi: kişiyi HİÇBİR mağazaya eklemeden davet eder. Kişi girişte
 * kendi mağazasını kurar ve kendi Etsy/API anahtarlarını girer (/kurulum).
 */
export async function inviteStudioUserAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  if (backendMode() !== "supabase") return { error: "Kullanıcı daveti yalnızca Supabase modunda çalışır (yerel mod tek yöneticilidir)." };
  if (!(await isPlatformAdmin())) return { error: "Mağazasız davet yalnızca platform yöneticisine açıktır." };
  const p = studioInviteSchema.safeParse(formObject(fd));
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const me = await requireUser();
  let r;
  try {
    r = await grantStudioAccess(p.data.email, { isAdmin: p.data.makeAdmin, invitedBy: me.id });
  } catch (e) {
    return { error: (e as Error).message };
  }
  await audit("platform.invite", "user", r.userId, { email: p.data.email, admin: p.data.makeAdmin, emailSent: r.invited });
  revalidatePath("/admin");
  return {
    ok: r.invited
      ? `${p.data.email} adresine davet gönderildi. Şifresini belirleyip girince kendi mağazasını kuracak.`
      : `${p.data.email} zaten kayıtlı; artık kendi mağazasını kurabilir.`,
  };
}

/** Platform yöneticisi: mağazasız hesabın yöneticiliğini değiştirir ya da iznini kaldırır (açılmış mağazalara dokunmaz). */
export async function updateStudioUserAction(userId: string, fd: FormData): Promise<void> {
  await requireAdmin();
  if (backendMode() !== "supabase" || !z.uuid().safeParse(userId).success) return;
  if (!(await isPlatformAdmin())) throw new Error("Yalnızca platform yöneticisi.");
  const sb = await createSupabaseServerClient();
  const op = String(fd.get("op"));
  const res =
    op === "remove"
      ? await sb.from("platform_accounts").delete().eq("user_id", userId)
      : await sb.from("platform_accounts").update({ is_admin: op === "admin" }).eq("user_id", userId);
  if (res.error) throw new Error(res.error.message);
  await audit("platform.update", "user", userId, { op });
  revalidatePath("/admin");
}
