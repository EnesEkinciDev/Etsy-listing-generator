import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { backendMode, env } from "@/lib/config/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Oturum yönetimi.
 * - Supabase modu: Supabase Auth (e-posta + şifre), çerezler @supabase/ssr ile.
 * - Yerel mod: tek yönetici; LOCAL_ADMIN_PASSWORD ile giriş, AUTH_SECRET ile
 *   HMAC imzalı httpOnly çerez. Her iki değişken de yoksa giriş kapalıdır.
 */

export const LOCAL_SESSION_COOKIE = "vf_session";
const SESSION_TTL_SECONDS = 60 * 60 * 12;
/** “Beni hatırla” işaretliyse yerel oturum süresi. */
const REMEMBER_TTL_SECONDS = 60 * 60 * 24 * 30;

export interface SessionUser {
  id: string;
  email: string | null;
  label: string;
  mode: "supabase" | "local";
}

function sign(payload: string, secret: string) {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createLocalToken(secret: string, now = Date.now(), ttlSeconds = SESSION_TTL_SECONDS) {
  const payload = Buffer.from(JSON.stringify({ sub: "local-admin", exp: Math.floor(now / 1000) + ttlSeconds })).toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
}

export function verifyLocalToken(token: string | undefined, secret: string, now = Date.now()): boolean {
  if (!token) return false;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return false;
  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as { exp: number };
    return data.exp * 1000 > now;
  } catch {
    return false;
  }
}

export function localAuthConfigured() {
  const e = env();
  return Boolean(e.AUTH_SECRET && e.LOCAL_ADMIN_PASSWORD);
}

export function checkLocalPassword(password: string) {
  const e = env();
  if (!e.LOCAL_ADMIN_PASSWORD) return false;
  const a = createHmac("sha256", "pw").update(password).digest();
  const b = createHmac("sha256", "pw").update(e.LOCAL_ADMIN_PASSWORD).digest();
  return timingSafeEqual(a, b);
}

export async function getSessionUser(): Promise<SessionUser | null> {
  // Oturuma bağlı her sayfa istek anında render edilir (build sırasında prerender edilmez).
  await connection();
  if (backendMode() === "supabase") {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) return null;
    return { id: data.user.id, email: data.user.email ?? null, label: data.user.email ?? data.user.id, mode: "supabase" };
  }
  const secret = env().AUTH_SECRET;
  if (!secret) return null;
  const token = (await cookies()).get(LOCAL_SESSION_COOKIE)?.value;
  if (!verifyLocalToken(token, secret)) return null;
  return { id: "local-admin", email: null, label: "Yerel yönetici", mode: "local" };
}

/** Her Server Component / Server Action başında çağrılır. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}

/** remember=false: tarayıcı oturumu çerezi (12 saatlik belirteç); true: 30 gün. */
export async function setLocalSessionCookie(remember = false) {
  const secret = env().AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET tanımlı değil.");
  const ttl = remember ? REMEMBER_TTL_SECONDS : SESSION_TTL_SECONDS;
  (await cookies()).set(LOCAL_SESSION_COOKIE, createLocalToken(secret, Date.now(), ttl), {
    httpOnly: true,
    sameSite: "lax",
    secure: env().NODE_ENV === "production",
    path: "/",
    ...(remember ? { maxAge: ttl } : {}),
  });
}

export async function clearLocalSessionCookie() {
  (await cookies()).delete(LOCAL_SESSION_COOKIE);
}
