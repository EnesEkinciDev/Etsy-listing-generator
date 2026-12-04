"use client";
import { useActionState, useEffect, useRef, useTransition, type FormEvent, type ReactNode } from "react";
import type { ActionState } from "@/app/actions/products";
import { FormStatus } from "@/components/form-status";
import { Button } from "@/components/ui";

/**
 * Server Action'a bağlı genel form kabuğu (alanlar sunucu bileşeninden gelir).
 * React 19'un otomatik form sıfırlaması yerine gönderimi elle yapar: hata
 * olduğunda girilen değerler korunur, başarıda form isteğe bağlı sıfırlanır.
 */
export function ActionForm({
  action,
  children,
  submitLabel = "Kaydet",
  className = "grid gap-4 md:grid-cols-2",
  resetOnSuccess = true,
  variant = "primary",
}: {
  action: (s: ActionState, f: FormData) => Promise<ActionState>;
  children: ReactNode;
  submitLabel?: string;
  className?: string;
  resetOnSuccess?: boolean;
  variant?: "primary" | "secondary";
}) {
  const [state, dispatch, pending] = useActionState(action, {});
  const [, startTransition] = useTransition();
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => dispatch(fd));
  };
  return (
    <form ref={ref} onSubmit={onSubmit} className={className}>
      {children}
      <div className="flex flex-wrap items-center gap-3 md:col-span-full">
        <Button type="submit" variant={variant} disabled={pending}>
          {pending ? "İşleniyor…" : submitLabel}
        </Button>
        <FormStatus state={state} listFieldErrors />
      </div>
    </form>
  );
}
