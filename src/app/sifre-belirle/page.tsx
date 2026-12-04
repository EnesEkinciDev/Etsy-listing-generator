import { connection } from "next/server";
import { requireUser } from "@/lib/auth/session";
import { PasswordForm } from "./password-form";

export const metadata = { title: "Şifre belirle" };

export default async function SetPasswordPage() {
  await connection();
  const user = await requireUser();
  return (
    <main className="flex min-h-screen items-center justify-center bg-charcoal px-4">
      <div className="w-full max-w-sm rounded-lg bg-ivory p-8 shadow-xl">
        <p className="font-serif text-3xl">Vesper Fern</p>
        <p className="mb-6 text-[11px] uppercase tracking-[0.2em] text-gold">Studio OS</p>
        <p className="mb-4 text-sm">
          <strong>{user.email ?? user.label}</strong> hesabı için bir şifre belirleyin. Sonraki girişlerde bu şifreyi kullanacaksınız.
        </p>
        <PasswordForm />
      </div>
    </main>
  );
}
