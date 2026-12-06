import Link from "next/link";
import { redirect } from "next/navigation";
import { Notice } from "@/components/ui";
import { getSessionUser, localAuthConfigured } from "@/lib/auth/session";
import { backendMode } from "@/lib/config/env";
import { EmailLinkHandler } from "./email-link-handler";
import { LoginForm } from "./login-form";

export const metadata = { title: "Giriş" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await getSessionUser()) redirect("/");
  const linkError = (await searchParams).hata === "baglanti";
  const mode = backendMode();
  return (
    <main className="flex min-h-screen items-center justify-center bg-charcoal px-4">
      <div className="w-full max-w-sm rounded-lg bg-ivory p-8 shadow-xl">
        <p className="font-serif text-3xl">Vesper Fern</p>
        <p className="mb-6 text-[11px] uppercase tracking-[0.2em] text-gold">Studio OS</p>
        {mode === "supabase" && <EmailLinkHandler />}
        {linkError && (
          <div className="mb-4">
            <Notice title="Bağlantı geçersiz">
              E-postadaki bağlantının süresi dolmuş ya da daha önce kullanılmış. Yeni bir davet veya şifre sıfırlama e-postası isteyin.
            </Notice>
          </div>
        )}
        {mode === "local" && !localAuthConfigured() ? (
          <Notice title="Kurulum gerekli">
            Supabase yapılandırılmadı ve yerel giriş bilgileri tanımlı değil. <code>.env.local</code> dosyasına{" "}
            <code>AUTH_SECRET</code> (en az 32 karakter) ve <code>LOCAL_ADMIN_PASSWORD</code> (en az 12 karakter) ekleyin. Ayrıntılar README.md
            dosyasında.
          </Notice>
        ) : (
          <LoginForm mode={mode} />
        )}
        {(mode === "supabase" || localAuthConfigured()) && (
          <p className="mt-6 border-t border-line pt-4 text-sm">
            Hesabınız yok mu?{" "}
            <Link className="text-teal underline" href="/basvuru">
              Müşteri olarak başvurun
            </Link>
          </p>
        )}
        <p className="mt-6 text-xs text-muted">{mode === "local" ? "Yerel mod: veriler .data/ klasöründe JSON olarak tutulur." : "Supabase Auth ile korunuyor."}</p>
      </div>
    </main>
  );
}
