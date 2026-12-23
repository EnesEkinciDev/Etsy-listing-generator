import { BrandMark } from "@/components/brand/brand-mark";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Notice } from "@/components/ui";
import { PatternPanel } from "@/components/public/pattern-panel";
import { homePath } from "@/lib/auth/home";
import { getSessionUser, localAuthConfigured } from "@/lib/auth/session";
import { backendMode } from "@/lib/config/env";
import { EmailLinkHandler } from "./email-link-handler";
import { LoginForm } from "./login-form";

export const metadata = { title: "Giriş" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await getSessionUser()) redirect(await homePath());
  const linkError = (await searchParams).hata === "baglanti";
  const mode = backendMode();
  return (
    <main className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden overflow-hidden bg-charcoal lg:block">
        <PatternPanel id="login-motif" className="absolute inset-0 h-full w-full" />
      </div>
      <div className="flex items-center justify-center bg-ivory px-5 py-10">
        <div className="w-full max-w-sm">
          <Link href="/" prefetch={false} className="mb-10 block w-fit">
            <BrandMark />
          </Link>
          <h1 className="text-3xl font-semibold">Giriş yapın</h1>
          <p className="mb-6 mt-1 text-sm text-muted">Ekip, mağaza sahibi ve müşteri aynı yerden girer. Hesabınıza tanımlı panel açılır.</p>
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
                Başvurun
              </Link>
            </p>
          )}
          <p className="mt-6 text-xs text-muted">{mode === "local" ? "Yerel mod: veriler .data/ klasöründe JSON olarak tutulur." : null}</p>
        </div>
      </div>
    </main>
  );
}
