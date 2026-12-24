"use server";
import { createClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/access";
import { createAccessLink, sendAccessEmail, setAccountPassword } from "@/lib/auth/accounts";
import { loginUrl } from "@/lib/auth/invite";
import { requireUser } from "@/lib/auth/session";
import { backendMode, env } from "@/lib/config/env";
import { audit } from "@/lib/data";
import { passwordField } from "@/lib/domain/account-access";
import { isPlatformAdmin } from "@/lib/services/applications";
import { listPlatformAccounts } from "@/lib/services/platform";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ActionState } from "./products";

const LOCAL = "Hesap işlemleri yalnızca Supabase modunda çalışır (yerel mod tek yöneticilidir).";
const sentMessage = (r: { email: string; kind: "invite" | "recovery" }) =>
  `${r.email} adresine ${r.kind === "invite" ? "davet yeniden" : "şifre yenileme e-postası"} gönderildi. Önceki bağlantılar artık geçersiz.`;

/** Ana panel yetkisi + hedef hesabın sistemde ve başkasına ait olduğu. Hata metni ya da null. */
async function platformTargetError(userId: string): Promise<string | null> {
  if (!(await isPlatformAdmin())) return "Bu işlem yalnızca ana panel yetkisi olan hesaplara açıktır.";
  if (backendMode() !== "supabase") return LOCAL;
  if (!z.uuid().safeParse(userId).success) return "Geçersiz kullanıcı.";
  if ((await requireUser()).id === userId) return "Kendi şifreniz için “Şifremi değiştir” bağlantısını kullanın.";
  if (!(await listPlatformAccounts())?.some((a) => a.userId === userId)) return "Hesap bulunamadı.";
  return null;
}

/** Ana panel: daveti yeniden gönderir ya da (giriş yapmış hesaba) şifre yenileme e-postası yollar. */
export async function sendAccountEmailAction(userId: string, prev: ActionState, fd: FormData): Promise<ActionState> {
  void prev;
  void fd;
  const denied = await platformTargetError(userId);
  if (denied) return { error: denied };
  let r;
  try {
    r = await sendAccessEmail(userId);
  } catch (e) {
    return { error: (e as Error).message };
  }
  await audit("account.email", "user", userId, { email: r.email, kind: r.kind });
  revalidatePath("/ana-panel/kullanicilar");
  return { ok: sentMessage(r) };
}

/** Ana panel: kişiye elden iletilecek tek kullanımlık bağlantı. Bağlantı denetim kaydına yazılmaz. */
export async function createAccountLinkAction(userId: string, prev: ActionState, fd: FormData): Promise<ActionState> {
  void prev;
  void fd;
  const denied = await platformTargetError(userId);
  if (denied) return { error: denied };
  let r;
  try {
    r = await createAccessLink(userId);
  } catch (e) {
    return { error: (e as Error).message };
  }
  await audit("account.link", "user", userId, { email: r.email });
  return { ok: "Bağlantı hazır. Yalnızca bu kişiye iletin: açan kişi hesabın şifresini belirler. Tek kullanımlıktır ve kısa sürede geçersiz olur.", copy: r.url };
}

/** Ana panel: hesaba yeni şifre verir. Şifre hiçbir yere kaydedilmez, denetimde yalnızca işlem görünür. */
export async function setAccountPasswordAction(userId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const denied = await platformTargetError(userId);
  if (denied) return { error: denied };
  const p = passwordField.safeParse(fd.get("password"));
  if (!p.success) return { error: p.error.issues[0].message };
  let r;
  try {
    r = await setAccountPassword(userId, p.data);
  } catch (e) {
    return { error: (e as Error).message };
  }
  await audit("account.password_set", "user", userId, { email: r.email });
  revalidatePath("/ana-panel/kullanicilar");
  return { ok: `${r.email} için yeni şifre kaydedildi. Açık oturumları kapatıldı; şifreyi kişiye siz iletin.` };
}

/**
 * Mağaza sahibi: kendi ekip üyesine yalnızca E-POSTA gönderir. Şifre yazma ve bağlantı görme ana panele
 * özeldir: sahip herhangi bir e-postayı ekibine ekleyebildiği için bunlar hesap ele geçirmeye yol açardı.
 */
export async function sendMemberEmailAction(userId: string, prev: ActionState, fd: FormData): Promise<ActionState> {
  void prev;
  void fd;
  const access = await requireAdmin();
  if (backendMode() !== "supabase") return { error: LOCAL };
  if (!z.uuid().safeParse(userId).success) return { error: "Geçersiz kullanıcı." };
  const sb = await createSupabaseServerClient();
  const member = await sb.from("workspace_members").select("user_id").eq("workspace_id", access.workspaceId).eq("user_id", userId).maybeSingle();
  if (member.error || !member.data) return { error: "Üye bulunamadı." };
  return sendAsOwner(userId, "/admin");
}

/** Mağaza sahibi: müşterinin portal kullanıcısına davet ya da şifre yenileme e-postası gönderir. */
export async function sendClientUserEmailAction(clientId: string, userId: string, prev: ActionState, fd: FormData): Promise<ActionState> {
  void prev;
  void fd;
  const access = await requireAdmin();
  if (backendMode() !== "supabase") return { error: LOCAL };
  if (!z.uuid().safeParse(userId).success || !z.uuid().safeParse(clientId).success) return { error: "Geçersiz kullanıcı." };
  const sb = await createSupabaseServerClient();
  const row = await sb.from("client_users").select("user_id").eq("workspace_id", access.workspaceId).eq("client_id", clientId).eq("user_id", userId).maybeSingle();
  if (row.error || !row.data) return { error: "Portal kullanıcısı bulunamadı." };
  return sendAsOwner(userId, `/clients/${clientId}`);
}

async function sendAsOwner(userId: string, path: string): Promise<ActionState> {
  let r;
  try {
    r = await sendAccessEmail(userId);
  } catch (e) {
    return { error: (e as Error).message };
  }
  await audit("account.email", "user", userId, { email: r.email, kind: r.kind });
  revalidatePath(path);
  return { ok: sentMessage(r) };
}

// ───────────────────────────── Oturumsuz ─────────────────────────────

/**
 * “Şifremi unuttum”. Oturum gerektirmez; hesabın var olup olmadığını açıklamaz.
 * Hız sınırı Supabase Auth'tadır. Denetim kaydı oturum istediği için Supabase'in kendi kaydında kalır.
 */
export async function requestPasswordResetAction(_: ActionState, fd: FormData): Promise<ActionState> {
  if (backendMode() !== "supabase") return { error: LOCAL };
  const email = z.email("Geçerli bir e-posta girin.").max(254).safeParse(String(fd.get("email") ?? "").trim().toLowerCase());
  if (!email.success) return { error: email.error.issues[0].message };
  const e = env();
  // Düz istemci (PKCE değil): bağlantı başka cihazda açılsa da çalışır.
  const anon = createClient(e.NEXT_PUBLIC_SUPABASE_URL!, e.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await anon.auth.resetPasswordForEmail(email.data, { redirectTo: await loginUrl() });
  // Hata yanıtı hesabın varlığını ele verebilir; yalnızca sunucu günlüğüne yazılır.
  if (error) console.error("[sifre-sifirlama]", error.code ?? error.message);
  return { ok: "Bu e-postayla bir hesap varsa şifre belirleme bağlantısı gönderildi. Birkaç dakika içinde gelmezse spam klasörüne bakın ya da yöneticinize yazın." };
}

const linkSchema = z.object({ token_hash: z.string().min(10).max(512), type: z.enum(["invite", "recovery"]) });

/** Kopyalanan bağlantıyı düğmeye basılınca harcar, oturumu açar ve şifre belirlemeye geçirir. */
export async function confirmAccessLinkAction(fd: FormData): Promise<void> {
  const p = linkSchema.safeParse({ token_hash: fd.get("token_hash"), type: fd.get("type") });
  if (backendMode() !== "supabase" || !p.success) redirect("/login?hata=baglanti");
  const sb = await createSupabaseServerClient();
  const { error } = await sb.auth.verifyOtp({ type: p.data.type, token_hash: p.data.token_hash });
  redirect(error ? "/login?hata=baglanti" : "/sifre-belirle");
}
