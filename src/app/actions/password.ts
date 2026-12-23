"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { homePath } from "@/lib/auth/home";
import { requireUser } from "@/lib/auth/session";
import { backendMode } from "@/lib/config/env";
import { audit } from "@/lib/data";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface PasswordState {
  error?: string;
}

const schema = z
  .object({
    password: z.string().min(12, "Şifre en az 12 karakter olmalı.").max(128, "Şifre en fazla 128 karakter olabilir."),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "Şifreler eşleşmiyor.", path: ["confirm"] });

/** Davet veya şifre sıfırlama bağlantısıyla oturum açmış kullanıcının şifresini belirler. */
export async function setPasswordAction(_: PasswordState, formData: FormData): Promise<PasswordState> {
  const user = await requireUser();
  if (backendMode() !== "supabase") return { error: "Şifre belirleme yalnızca Supabase modunda kullanılır." };
  const parsed = schema.safeParse({ password: formData.get("password"), confirm: formData.get("confirm") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: "Şifre kaydedilemedi. Bağlantının süresi dolmuş olabilir; yeni davet veya sıfırlama e-postası isteyin." };

  await audit("auth.password_set", "user", user.id);
  redirect(await homePath(supabase));
}

const linkSchema = z.object({ accessToken: z.string().min(20).max(4096), refreshToken: z.string().min(1).max(512) });

/**
 * Supabase'in varsayılan davet/sıfırlama e-postaları (özel SMTP yokken şablon
 * değiştirilemez) oturumu URL parçasında (#access_token=...) taşır. Parça sunucuya
 * gitmediği için giriş ekranındaki istemci bileşeni token'ları buraya iletir;
 * oturum sunucuda doğrulanıp çereze yazılır.
 */
export async function acceptEmailLinkAction(input: { accessToken: string; refreshToken: string }): Promise<PasswordState> {
  if (backendMode() !== "supabase") return { error: "Bu bağlantı yalnızca Supabase modunda geçerlidir." };
  const parsed = linkSchema.safeParse(input);
  if (!parsed.success) return { error: "Bağlantı geçersiz." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.setSession({ access_token: parsed.data.accessToken, refresh_token: parsed.data.refreshToken });
  if (error) return { error: "Bağlantının süresi dolmuş ya da daha önce kullanılmış. Yeni bir davet veya şifre sıfırlama e-postası isteyin." };
  redirect("/sifre-belirle");
}
