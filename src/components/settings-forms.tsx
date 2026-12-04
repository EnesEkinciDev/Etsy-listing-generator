"use client";
import { useActionState } from "react";
import type { ActionState } from "@/app/actions/products";
import { FormStatus } from "@/components/form-status";
import { Button } from "@/components/ui";
import type { ReactNode } from "react";

/** Server Action'a bağlı genel form kabuğu (alanlar sunucu bileşeninden gelir). */
export function ActionForm({
  action,
  children,
  submitLabel = "Kaydet",
  className = "grid gap-4 md:grid-cols-2",
}: {
  action: (s: ActionState, f: FormData) => Promise<ActionState>;
  children: ReactNode;
  submitLabel?: string;
  className?: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className={className}>
      {children}
      <div className="flex items-center gap-3 md:col-span-full">
        <Button type="submit" disabled={pending}>
          {pending ? "Kaydediliyor…" : submitLabel}
        </Button>
        <FormStatus state={state} />
      </div>
    </form>
  );
}
