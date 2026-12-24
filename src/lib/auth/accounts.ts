import "server-only";
import { inviteAvailable, loginUrl, siteOrigin } from "@/lib/auth/invite";
import { authErrorMessage } from "@/lib/domain/account-access";
import { createSupabaseServiceClient } from "@/lib/supabase/server";

/**
 * Var olan hesapların giriş işlemleri (Supabase Auth yönetim API'si, service_role).
 * RLS'i atlar: çağıran Server Action hesabın üzerinde yetkisi olduğunu ÖNCE doğrular.
 */
export interface AuthStatus {
  /** Davet bağlantısı hiç kullanılmamış. */
  pending: boolean;
  invitedAt: string | null;
  lastSignInAt: string | null;
}

async function authUser(userId: string) {
  if (!inviteAvailable()) throw new Error("Sunucuda SUPABASE_SERVICE_ROLE_KEY tanımlı değil.");
  const admin = createSupabaseServiceClient();
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error) throw new Error(authErrorMessage(error));
  if (!data.user.email) throw new Error("Hesabın e-posta adresi yok.");
  return { admin, email: data.user.email, pending: !data.user.email_confirmed_at };
}

/** Bekleyen hesaba daveti yeniden, giriş yapmış hesaba şifre yenileme e-postasını gönderir. */
export async function sendAccessEmail(userId: string): Promise<{ email: string; kind: "invite" | "recovery" }> {
  const { admin, email, pending } = await authUser(userId);
  const redirectTo = await loginUrl();
  const { error } = pending ? await admin.auth.admin.inviteUserByEmail(email, { redirectTo }) : await admin.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) throw new Error(`E-posta gönderilemedi: ${authErrorMessage(error)}`);
  return { email, kind: pending ? "invite" : "recovery" };
}

/**
 * E-posta göndermeden tek kullanımlık şifre belirleme bağlantısı üretir. Önceki bağlantı geçersiz olur.
 * Adres, düğmeye basılana kadar bağlantıyı harcamayan ara sayfadır (mesajlaşma uygulamalarının önizlemesi yakmasın).
 */
export async function createAccessLink(userId: string): Promise<{ email: string; url: string }> {
  const { admin, email, pending } = await authUser(userId);
  const origin = await siteOrigin();
  if (!origin) throw new Error("Site adresi belirlenemedi.");
  const type = pending ? "invite" : "recovery";
  const { data, error } = await admin.auth.admin.generateLink({ type, email });
  if (error) throw new Error(`Bağlantı oluşturulamadı: ${authErrorMessage(error)}`);
  return { email, url: `${origin}/login/baglanti?${new URLSearchParams({ token_hash: data.properties.hashed_token, type })}` };
}

/** Yeni şifre yazar; bekleyen hesabı da etkinleştirir. Supabase kişinin açık oturumlarını kapatır. */
export async function setAccountPassword(userId: string, password: string): Promise<{ email: string }> {
  const { admin, email } = await authUser(userId);
  const { error } = await admin.auth.admin.updateUserById(userId, { password, email_confirm: true });
  if (error) throw new Error(`Şifre kaydedilemedi: ${authErrorMessage(error)}`);
  return { email };
}

/** Hesapların davet/giriş durumu. Okunamazsa null: arayüz durumu göstermez, tahmin etmez. */
export async function authStatuses(): Promise<Map<string, AuthStatus> | null> {
  if (!inviteAvailable()) return null;
  const admin = createSupabaseServiceClient();
  const out = new Map<string, AuthStatus>();
  const perPage = 1000;
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) return null;
    for (const u of data.users) out.set(u.id, { pending: !u.email_confirmed_at, invitedAt: u.invited_at ?? null, lastSignInAt: u.last_sign_in_at ?? null });
    if (data.users.length < perPage) return out;
  }
}
