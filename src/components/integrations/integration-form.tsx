"use client";
import { useActionState, useTransition, useState } from "react";
import { deleteIntegrationValueAction, saveIntegrationAction } from "@/app/actions/integrations";
import type { ActionState } from "@/app/actions/products";
import { FieldError, FormStatus } from "@/components/form-status";
import { Badge, Button, Field, Input } from "@/components/ui";

/** Sunucudan gelen alan özeti. Düz metin gizli değer İÇERMEZ (yalnızca maske). */
export interface FieldView {
  name: string;
  label: string;
  kind: "secret" | "text" | "url";
  scope: "account" | "shop";
  hint?: string;
  source: "panel" | "env" | null;
  display: string | null;
  updatedAt: string | null;
  undecryptable: boolean;
}

function sourceBadge(f: FieldView) {
  if (f.source === "panel") return <Badge tone="teal">Panelden girildi</Badge>;
  if (f.source === "env") return <Badge tone="gold">Ortam değişkeni</Badge>;
  return <Badge>Girilmedi</Badge>;
}

function DeleteButton({ name, label }: { name: string; label: string }) {
  const [pending, start] = useTransition();
  const [state, setState] = useState<ActionState>({});
  return (
    <span className="inline-flex items-center gap-2">
      <Button
        type="button"
        variant="ghost"
        className="px-2 py-1 text-xs text-burgundy"
        disabled={pending}
        aria-label={`${label} değerini sil`}
        onClick={() => start(async () => setState(await deleteIntegrationValueAction(name)))}
      >
        {pending ? "Siliniyor…" : "Sil"}
      </Button>
      {state.error && <span className="text-xs text-burgundy">{state.error}</span>}
    </span>
  );
}

export function IntegrationForm({
  integration,
  integrationName,
  fields,
  disabled,
}: {
  integration: string;
  integrationName: string;
  fields: FieldView[];
  disabled: boolean;
}) {
  const [state, formAction, pending] = useActionState(saveIntegrationAction, {});
  return (
    <form action={formAction} className="grid gap-4 px-5 py-4 md:grid-cols-2" autoComplete="off">
      <input type="hidden" name="integration" value={integration} />
      {fields.map((f) => {
        const id = `int-${f.name}`;
        return (
          <Field
            key={f.name}
            label={f.label}
            htmlFor={id}
            hint={
              <>
                {f.hint && <span className="block">{f.hint}</span>}
                <span className="mt-1 flex flex-wrap items-center gap-2">
                  {sourceBadge(f)}
                  <Badge tone={f.scope === "shop" ? "gold" : "neutral"}>{f.scope === "shop" ? "Bu mağazaya özel" : "Tüm mağazalarda ortak"}</Badge>
                  {f.display && <span className="font-mono">{f.display}</span>}
                  {f.updatedAt && f.source === "panel" && <span>· {new Date(f.updatedAt).toLocaleString("tr-TR")}</span>}
                  {f.source === "panel" && !disabled && <DeleteButton name={f.name} label={`${integrationName} ${f.label}`} />}
                </span>
                {f.undecryptable && (
                  <span className="mt-1 block text-burgundy">Kayıtlı değer mevcut şifreleme anahtarıyla çözülemedi; yeniden girin.</span>
                )}
              </>
            }
          >
            <Input
              id={id}
              name={f.name}
              type={f.kind === "text" ? "text" : "password"}
              autoComplete="off"
              spellCheck={false}
              disabled={disabled}
              aria-label={`${integrationName} ${f.label}`}
              placeholder={f.source ? "Değiştirmek için yeni değer girin" : "Henüz girilmedi"}
            />
            <FieldError state={state} name={f.name} />
          </Field>
        );
      })}
      <div className="flex items-center gap-3 md:col-span-full">
        <Button type="submit" disabled={pending || disabled} aria-label={`${integrationName} kaydet`}>
          {pending ? "Kaydediliyor…" : "Kaydet"}
        </Button>
        <FormStatus state={state} />
      </div>
    </form>
  );
}
