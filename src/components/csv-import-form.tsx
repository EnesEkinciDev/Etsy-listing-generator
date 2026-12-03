"use client";
import { useActionState } from "react";
import type { ActionState } from "@/app/actions/products";
import { FormStatus } from "@/components/form-status";
import { Button, Input } from "@/components/ui";

export function CsvImportForm({ action, label }: { action: (s: ActionState, f: FormData) => Promise<ActionState>; label: string }) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3">
      <Input name="file" type="file" accept=".csv,text/csv" required aria-label={`${label}: CSV dosyası`} />
      <Button type="submit" disabled={pending}>
        {pending ? "İçe aktarılıyor…" : label}
      </Button>
      <FormStatus state={state} />
    </form>
  );
}
