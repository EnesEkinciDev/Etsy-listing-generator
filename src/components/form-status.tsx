import type { ActionState } from "@/app/actions/products";

export function FormStatus({ state }: { state: ActionState }) {
  if (state.error)
    return (
      <div className="text-sm text-burgundy" role="alert">
        <p>{state.error}</p>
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
      <p className="text-sm text-[#2e5b2b]" role="status">
        {state.ok}
      </p>
    );
  return null;
}

export function FieldError({ state, name }: { state: ActionState; name: string }) {
  const msg = state.fieldErrors?.[name];
  return msg ? <p className="mt-1 text-xs text-burgundy">{msg}</p> : null;
}
