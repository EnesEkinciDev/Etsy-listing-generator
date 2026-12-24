"use client";
import { useActionState } from "react";
import { Button, Field, Input } from "@/components/ui";
import { loginAction, type LoginState } from "@/app/actions/auth";

export function LoginForm({ mode }: { mode: "local" | "supabase" }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, {});
  return (
    <form action={action} className="space-y-5">
      {mode === "supabase" && (
        <Field label="E-posta" htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </Field>
      )}
      <Field label={mode === "local" ? "Yönetici şifresi" : "Şifre"} htmlFor="password">
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="remember" className="h-4 w-4 accent-teal" />
        Beni hatırla
        <span className="text-xs text-muted">(ortak bilgisayarda işaretlemeyin)</span>
      </label>
      {state.error && (
        <p className="text-sm text-burgundy" role="alert">
          {state.error}
        </p>
      )}
      <Button type="submit" disabled={pending} className="w-full py-3">
        {pending ? "Giriş yapılıyor…" : "Giriş yap"}
      </Button>
    </form>
  );
}
