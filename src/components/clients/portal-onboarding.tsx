import Link from "next/link";
import { portalCompleteOnboardingAction } from "@/app/actions/portal";
import { Button, Card } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { OnboardingStep } from "@/lib/domain/client-applications";

/** Müşterinin portala ilk girişinde gösterilen karşılama: mağazayı tanımlama ve ilk adımlar. */
export function PortalOnboarding({ clientName, steps }: { clientName: string; steps: OnboardingStep[] }) {
  const required = steps.filter((s) => !s.optional);
  const doneCount = required.filter((s) => s.done).length;
  return (
    <Card className="border-gold/60 bg-[#fbf7ef]" data-testid="portal-onboarding">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line px-5 py-4">
        <div>
          <h2 className="text-xl font-semibold">Hoş geldiniz, {clientName}! Portalı 3 adımda kurun</h2>
          <p className="mt-0.5 text-sm text-muted">
            Bu portalda siparişlerinizi bize gönderir, ödeyeceğiniz tutarı ve üretim durumunu takip edersiniz. {doneCount}/{required.length} adım tamam.
          </p>
        </div>
        <form action={portalCompleteOnboardingAction}>
          <Button type="submit" variant="secondary" className="text-xs">
            Anladım, bu kartı kapat
          </Button>
        </form>
      </div>
      <ol className="grid gap-3 p-5 md:grid-cols-2">
        {steps.map((s, i) => (
          <li key={s.key} className={cn("rounded-md border bg-white p-4", s.done ? "border-[#c9dfc6]" : "border-line")}>
            <p className="flex items-center gap-2 font-medium">
              <span
                className={cn(
                  "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs",
                  s.done ? "bg-[#2e5b2b] text-white" : "bg-charcoal text-ivory",
                )}
                aria-hidden
              >
                {s.done ? "✓" : i + 1}
              </span>
              {s.title}
              {s.done && <span className="sr-only">(tamam)</span>}
            </p>
            <p className="mt-1 text-sm text-muted">{s.body}</p>
            <Link href={s.href} className="mt-2 inline-block text-sm text-teal underline">
              {s.cta} →
            </Link>
          </li>
        ))}
      </ol>
    </Card>
  );
}
