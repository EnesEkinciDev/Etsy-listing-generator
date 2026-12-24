import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { requireUser } from "@/lib/auth/session";
import { backendMode } from "@/lib/config/env";
import { getActiveShop } from "@/lib/data/shops";
import { canUseModule, hasPermission, isAdmin, isModuleKey, isPermissionKey, PERMISSIONS, type MemberAccess, type ModuleKey, type PermissionKey, type Role } from "@/lib/domain/access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Veri erişim katmanı (DAL) yetki kontrolleri. proxy.ts her istekte yol bazlı
 * kontrol yapar; buradaki fonksiyonlar Server Action'larda ve sayfalarda ikinci
 * (asıl) kontroldür — bir eylem başka bir sayfa adresinden çağrılsa bile çalışır.
 */
export const getMemberAccess = cache(async (): Promise<MemberAccess> => {
  const access = await getMemberAccessForShop((await getActiveShop()).id);
  if (!access) redirect("/erisim-yok");
  return access;
});

/** Belirli bir mağazadaki üyelik (üye değilse null). Etkin mağazayı değiştirmez. */
export const getMemberAccessForShop = cache(async (shopId: string): Promise<MemberAccess | null> => {
  const user = await requireUser();
  if (backendMode() === "local") return { workspaceId: shopId, role: "OWNER", modules: null, permissions: [] };
  const sb = await createSupabaseServerClient();
  const q = (cols: string) => sb.from("workspace_members").select(cols).eq("workspace_id", shopId).eq("user_id", user.id).maybeSingle();
  let res = await q("role, modules, permissions");
  // Migration'lar henüz uygulanmamışsa eski davranış: yetki yok / tüm modüller.
  if (res.error && /permissions/.test(res.error.message)) res = await q("role, modules");
  if (res.error && /modules/.test(res.error.message)) res = await q("role");
  if (res.error) return null;
  if (!res.data) {
    // Platform yöneticisi üyesi olmadığı müşteri mağazasında sahip yetkisiyle çalışır (RLS de aynı kuralı uygular).
    const pa = await sb.from("platform_accounts").select("is_admin").eq("user_id", user.id).maybeSingle();
    if (pa.error || !pa.data?.is_admin) return null;
    return { workspaceId: shopId, role: "OWNER", modules: null, permissions: [], viaPlatformAdmin: true };
  }
  const row = res.data as unknown as { role: Role; modules?: string[] | null; permissions?: string[] | null };
  if (row.role !== "OWNER") {
    // Ana panel yetkisi, mağazadaki daha dar üyelikten önce gelir (RLS'deki is_platform_admin() ile aynı kural).
    const pa = await sb.from("platform_accounts").select("is_admin").eq("user_id", user.id).maybeSingle();
    if (!pa.error && pa.data?.is_admin) return { workspaceId: shopId, role: "OWNER", modules: null, permissions: [] };
  }
  return {
    workspaceId: shopId,
    role: row.role,
    modules: row.modules ? row.modules.filter(isModuleKey) : null,
    permissions: (row.permissions ?? []).filter(isPermissionKey),
  };
});

export async function requireModule(m: ModuleKey): Promise<MemberAccess> {
  const access = await getMemberAccess();
  if (!canUseModule(access, m)) redirect("/erisim-yok");
  return access;
}

export async function requireAdmin(): Promise<MemberAccess> {
  const access = await getMemberAccess();
  if (!isAdmin(access)) redirect("/erisim-yok");
  return access;
}

/** Kullanıcının müşteri portalı bağlantıları (müşteri kullanıcısı değilse boş). */
export const getPortalLinks = cache(async (): Promise<{ clientId: string; workspaceId: string }[]> => {
  const user = await requireUser();
  if (backendMode() === "local") return [];
  const sb = await createSupabaseServerClient();
  const { data, error } = await sb.from("client_users").select("client_id, workspace_id").eq("user_id", user.id);
  if (error) return []; // migration yoksa portal yok
  return (data ?? []).map((r) => ({ clientId: r.client_id as string, workspaceId: r.workspace_id as string }));
});

/** Paylaşılan Server Action'lar için: modüllerden en az birine yetki yeterlidir. */
export async function requireAnyModule(...modules: ModuleKey[]): Promise<MemberAccess> {
  const access = await getMemberAccess();
  if (!modules.some((m) => canUseModule(access, m))) redirect("/erisim-yok");
  return access;
}

/** Özel yetki (ör. fiyat yönetimi). Yoksa Server Action'ın döndüreceği hata mesajı. */
export async function permissionError(p: PermissionKey): Promise<string | null> {
  const access = await getMemberAccess();
  if (hasPermission(access, p)) return null;
  const label = PERMISSIONS.find((x) => x.key === p)?.label ?? p;
  return `Bu işlem için “${label}” yetkisi gerekir. Mağaza sahibi Yönetim sayfasından verebilir.`;
}

export async function canUsePermission(p: PermissionKey): Promise<boolean> {
  return hasPermission(await getMemberAccess(), p);
}
