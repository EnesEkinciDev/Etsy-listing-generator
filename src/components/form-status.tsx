import { CopyButton } from "@/components/design/copy-button";
import type { ActionState } from "@/app/actions/products";

/** `listFieldErrors`: alan hataları alanların yanında gösterilmiyorsa liste halinde göster. */
export function FormStatus({ state, listFieldErrors = false }: { state: ActionState; listFieldErrors?: boolean }) {
  if (state.error)
    return (
      <div className="text-sm text-burgundy" role="alert">
        <p>{state.error}</p>
        {listFieldErrors && !state.details && state.fieldErrors && (
          <ul className="mt-1 list-disc pl-5 text-xs">
            {Object.entries(state.fieldErrors).map(([k, v]) => (
              <li key={k}>{v}</li>
            ))}
          </ul>
        )}
        {state.details && (
          <ul className="mt-1 list-disc pl-5 text-xs">
            {state.details.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        )}
      </div>
    );
  if (state.ok)
    return (
      <div className="min-w-0 text-sm text-ok" role="status">
        <p>{state.ok}</p>
        {state.copy && (
          <div className="mt-2 space-y-2 text-charcoal">
            <code className="block break-all text-xs" data-testid="copy-value">
              {state.copy}
            </code>
            <CopyButton text={state.copy} />
          </div>
        )}
      </div>
    );
  return null;
}

export function FieldError({ state, name }: { state: ActionState; name: string }) {
  const msg = state.fieldErrors?.[name];
  return msg ? <p className="mt-1 text-xs text-burgundy">{msg}</p> : null;
}
