"use client";
import { useActionState } from "react";
import { Button, Field, Input } from "@/components/ui";
import { setPasswordAction, type PasswordState } from "@/app/actions/password";

export function PasswordForm() {
  const [state, action, pending] = useActionState<PasswordState, FormData>(setPasswordAction, {});
  return (
    <form action={action} className="space-y-4">
      <Field label="Yeni şifre" htmlFor="password" hint="En az 12 karakter.">
        <Input id="password" name="password" type="password" autoComplete="new-password" minLength={12} required />
      </Field>
      <Field label="Yeni şifre (tekrar)" htmlFor="confirm">
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={12} required />
      </Field>
      {state.error && (
        <p className="text-sm text-burgundy" role="alert">
          {state.error}
        </p>
      )}
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Kaydediliyor…" : "Şifreyi kaydet"}
      </Button>
    </form>
  );
}
