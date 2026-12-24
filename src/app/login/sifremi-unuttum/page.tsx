import Link from "next/link";
import { requestPasswordResetAction } from "@/app/actions/accounts";
import { BrandMark } from "@/components/brand/brand-mark";
import { ActionForm } from "@/components/settings-forms";
import { Field, Input, Notice } from "@/components/ui";
import { backendMode } from "@/lib/config/env";
import { connection } from "next/server";

export const metadata = { title: "Şifremi unuttum" };

export default async function ForgotPasswordPage() {
  await connection();
  return (
    <main className="flex min-h-screen items-center justify-center bg-charcoal px-4">
      <div className="w-full max-w-sm rounded-lg bg-ivory p-8 sm:p-10">
        <div className="mb-6">
          <BrandMark />
        </div>
        <h1 className="mb-3 text-2xl">Şifremi unuttum</h1>
        {backendMode() === "local" ? (
          <Notice tone="amber" title="Yerel mod">
            Yerel modda şifre <code>LOCAL_ADMIN_PASSWORD</code> değişkeninden gelir.
          </Notice>
        ) : (
          <>
            <p className="mb-5 text-sm text-muted">E-postanıza yeni şifre belirleme bağlantısı gönderelim. Davetinizin süresi dolduysa da bunu kullanabilirsiniz.</p>
            <ActionForm action={requestPasswordResetAction} submitLabel="Bağlantı gönder" className="grid gap-4">
              <Field label="E-posta" htmlFor="reset-email">
                <Input id="reset-email" name="email" type="email" autoComplete="email" required maxLength={254} />
              </Field>
            </ActionForm>
          </>
        )}
        <p className="mt-6 border-t border-line pt-4 text-sm">
          <Link className="text-teal underline" href="/login">
            Girişe dön
          </Link>
        </p>
      </div>
    </main>
  );
}
