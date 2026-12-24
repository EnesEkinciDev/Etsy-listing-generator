import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { homePath } from "@/lib/auth/home";
import { backendMode } from "@/lib/config/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Supabase e-posta bağlantıları (davet, şifre sıfırlama) buraya gelir:
 *   {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite
 * Token doğrulanınca oturum çerezi yazılır ve kullanıcı şifre belirleme ekranına gider.
 */
const ALLOWED: EmailOtpType[] = ["invite", "recovery", "signup", "email", "magiclink", "email_change"];

export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const fail = new URL("/login?hata=baglanti", request.url);

  if (backendMode() !== "supabase" || !tokenHash || !type || !ALLOWED.includes(type)) return NextResponse.redirect(fail);

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
  if (error) return NextResponse.redirect(fail);

  const next = type === "invite" || type === "recovery" ? "/sifre-belirle" : await homePath(supabase);
  return NextResponse.redirect(new URL(next, request.url));
}
