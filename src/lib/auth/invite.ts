import "server-only";
import { headers } from "next/headers";
import { env } from "@/lib/config/env";
import { authErrorMessage, type InviteResult } from "@/lib/domain/account-access";
import { createSupabaseServiceClient } from "@/lib/supabase/server";

/**
 * E-posta ile kullanıcı daveti (Supabase Auth). Kayıt kapalı olduğu için yeni
 * kullanıcılar yalnızca davetle gelir. Davet service_role anahtarı ister; bu
 * anahtar yalnızca sunucuda kullanılır (Vercel ortam değişkeni).
 */
export function inviteAvailable() {
  return Boolean(env().SUPABASE_SERVICE_ROLE_KEY && env().NEXT_PUBLIC_SUPABASE_URL);
}

/** İsteğin geldiği site adresi (sonunda / yok). */
export async function siteOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  return host ? `${proto}://${host}` : null;
}

export async function loginUrl() {
  const origin = await siteOrigin();
  return origin ? `${origin}/login` : undefined;
}

/**
 * Hesap yoksa davet eder. Varsa ve daveti hiç kabul edilmemişse daveti yeniden gönderir
 * (bağlantılar kısa ömürlüdür); gönderim başarısız olsa bile hesap döner ki yetki kaydedilebilsin.
 * Kabul edilmiş hesaba e-posta gitmez, yalnızca bağlanır.
 */
export async function inviteOrFindUser(email: string): Promise<{ userId: string } & InviteResult> {
  if (!inviteAvailable()) throw new Error("Davet için SUPABASE_SERVICE_ROLE_KEY sunucu ortam değişkeni gerekli.");
  const admin = createSupabaseServiceClient();
  const existing = await admin.rpc("find_user_id_by_email", { p_email: email });
  if (existing.error) throw new Error(`Kullanıcı aranamadı: ${existing.error.message}`);
  if (existing.data) {
    const userId = existing.data as string;
    const found = await admin.auth.admin.getUserById(userId);
    if (found.error) throw new Error(`Kullanıcı okunamadı: ${authErrorMessage(found.error)}`);
    if (found.data.user.email_confirmed_at) return { userId, invited: false, pending: false, emailError: null };
    const again = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: await loginUrl() });
    return { userId, invited: !again.error, pending: true, emailError: again.error ? authErrorMessage(again.error) : null };
  }
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: await loginUrl() });
  if (error || !data.user) throw new Error(`Davet gönderilemedi: ${authErrorMessage(error)}`);
  return { userId: data.user.id, invited: true, pending: true, emailError: null };
}
