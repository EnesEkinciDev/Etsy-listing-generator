import "server-only";
import { headers } from "next/headers";
import { env } from "@/lib/config/env";
import { createSupabaseServiceClient } from "@/lib/supabase/server";

/**
 * E-posta ile kullanıcı daveti (Supabase Auth). Kayıt kapalı olduğu için yeni
 * kullanıcılar yalnızca davetle gelir. Davet service_role anahtarı ister; bu
 * anahtar yalnızca sunucuda kullanılır (Vercel ortam değişkeni).
 * Kullanıcı zaten varsa yeni e-posta gönderilmez, mevcut hesap bağlanır.
 */
export function inviteAvailable() {
  return Boolean(env().SUPABASE_SERVICE_ROLE_KEY && env().NEXT_PUBLIC_SUPABASE_URL);
}

async function loginUrl() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  return host ? `${proto}://${host}/login` : undefined;
}

export async function inviteOrFindUser(email: string): Promise<{ userId: string; invited: boolean }> {
  if (!inviteAvailable()) throw new Error("Davet için SUPABASE_SERVICE_ROLE_KEY sunucu ortam değişkeni gerekli.");
  const admin = createSupabaseServiceClient();
  const existing = await admin.rpc("find_user_id_by_email", { p_email: email });
  if (existing.error) throw new Error(`Kullanıcı aranamadı: ${existing.error.message}`);
  if (existing.data) return { userId: existing.data as string, invited: false };
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: await loginUrl() });
  if (error || !data.user) throw new Error(`Davet gönderilemedi: ${error?.message ?? "bilinmeyen hata"}`);
  return { userId: data.user.id, invited: true };
}
