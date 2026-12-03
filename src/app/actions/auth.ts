"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { checkLocalPassword, clearLocalSessionCookie, localAuthConfigured, setLocalSessionCookie } from "@/lib/auth/session";
import { backendMode } from "@/lib/config/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface LoginState {
  error?: string;
}

// Basit, süreç içi deneme sınırlayıcı (yerel mod). Üretimde Supabase Auth'un kendi limitleri geçerlidir.
const attempts = new Map<string, { n: number; until: number }>();

export async function loginAction(_: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = z
    .object({ email: z.string().optional(), password: z.string().min(1, "Şifre gerekli.") })
    .safeParse({ email: formData.get("email") ?? undefined, password: formData.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  if (backendMode() === "supabase") {
    const email = z.email("Geçerli bir e-posta girin.").safeParse(parsed.data.email);
    if (!email.success) return { error: email.error.issues[0].message };
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signInWithPassword({ email: email.data, password: parsed.data.password });
    if (error) return { error: "Giriş başarısız. E-posta veya şifre hatalı." };
    redirect("/");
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
  await setLocalSessionCookie();
  redirect("/");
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
