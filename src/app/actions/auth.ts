"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { checkLocalPassword, clearLocalSessionCookie, localAuthConfigured, setLocalSessionCookie } from "@/lib/auth/session";
import { homePath } from "@/lib/auth/home";
import { REMEMBER_COOKIE } from "@/lib/auth/remember";
import { backendMode } from "@/lib/config/env";
import { checkbox } from "@/lib/forms";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface LoginState {
  error?: string;
}

// Basit, süreç içi deneme sınırlayıcı (yerel mod). Üretimde Supabase Auth'un kendi limitleri geçerlidir.
const attempts = new Map<string, { n: number; until: number }>();

export async function loginAction(_: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = z
    .object({ email: z.string().optional(), password: z.string().min(1, "Şifre gerekli."), remember: checkbox })
    .safeParse({ email: formData.get("email") ?? undefined, password: formData.get("password"), remember: formData.get("remember") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  if (backendMode() === "supabase") {
    const email = z.email("Geçerli bir e-posta girin.").safeParse(parsed.data.email);
    if (!email.success) return { error: email.error.issues[0].message };
    const supabase = await createSupabaseServerClient({ remember: parsed.data.remember });
    const { error } = await supabase.auth.signInWithPassword({ email: email.data, password: parsed.data.password });
    if (error) return { error: "Giriş başarısız. E-posta veya şifre hatalı." };
    await setRememberChoice(parsed.data.remember);
    redirect(await homePath(supabase));
  }

  if (!localAuthConfigured()) return { error: "Yerel giriş yapılandırılmadı. .env.local içinde AUTH_SECRET ve LOCAL_ADMIN_PASSWORD tanımlayın." };
  const key = "local";
  const a = attempts.get(key);
  if (a && a.until > Date.now()) return { error: "Çok fazla deneme. Bir dakika sonra tekrar deneyin." };
  if (!checkLocalPassword(parsed.data.password)) {
    const n = (a?.n ?? 0) + 1;
    attempts.set(key, { n, until: n >= 5 ? Date.now() + 60_000 : 0 });
    return { error: "Şifre hatalı." };
  }
  attempts.delete(key);
  await setLocalSessionCookie(parsed.data.remember);
  redirect(await homePath());
}

/** Seçim çerezi: hatırlanmayan oturumda tarayıcı oturumu çerezi ("0"); hatırlananda silinir. */
async function setRememberChoice(remember: boolean) {
  const store = await cookies();
  if (remember) store.delete(REMEMBER_COOKIE);
  else store.set(REMEMBER_COOKIE, "0", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
}

export async function logoutAction() {
  if (backendMode() === "supabase") {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  } else {
    await clearLocalSessionCookie();
  }
  redirect("/login");
}
