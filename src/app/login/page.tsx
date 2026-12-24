import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Notice } from "@/components/ui";
import { Wordmark } from "@/components/public/public-shell";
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
    <main className="grid min-h-screen lg:grid-cols-[1.15fr_1fr]">
      <div className="relative hidden overflow-hidden bg-charcoal lg:block">
        <Image src="/brand/pantheon-tall.webp" alt="" fill priority sizes="55vw" className="object-contain object-bottom" />
      </div>
      <div className="flex items-center justify-center bg-white px-5 py-10">
        <div className="w-full max-w-sm">
          <Link href="/" prefetch={false} className="mb-14 block w-fit">
            <Wordmark />
          </Link>
          <h1 className="text-4xl">Atölye açık.</h1>
          <p className="mb-8 mt-3 text-[15px] leading-relaxed text-muted">E-postanızla girin; hangi panel sizinse o açılır.</p>
          {mode === "supabase" && <EmailLinkHandler />}
          {linkError && (
            <div className="mb-4">
              <Notice title="Bağlantı geçersiz">
                E-postadaki bağlantının süresi dolmuş ya da daha önce kullanılmış. Aşağıdaki “Şifremi unuttum” ile kendinize yeni bağlantı gönderebilirsiniz.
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
          {mode === "supabase" && (
            <p className="mt-4 text-sm">
              <Link className="text-teal underline" href="/login/sifremi-unuttum">
                Şifremi unuttum
              </Link>
            </p>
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
