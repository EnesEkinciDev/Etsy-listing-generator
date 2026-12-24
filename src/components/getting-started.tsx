import Link from "next/link";
import type { StartStep } from "@/lib/services/getting-started";
import { cn } from "@/lib/cn";

/** Genel Bakış'taki adım adım başlangıç rehberi. Tüm adımlar tamamlanınca gizlenir. */
export function GettingStarted({ steps, shopLabel }: { steps: StartStep[]; shopLabel: string }) {
  const done = steps.filter((s) => s.done).length;
  const nextIdx = steps.findIndex((s) => !s.done);
  const allDone = nextIdx < 0;
  if (steps.length === 0 || allDone) return null;
  return (
    <details open={!allDone} className="group rounded-lg border border-line bg-white" data-testid="getting-started">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4">
        <div>
          <p className="font-serif text-xl">Nereden başlamalı?</p>
          <p className="text-xs text-muted">
            {shopLabel} için önerilen iş akışı. Adımlar sistemdeki gerçek kayıtlara göre işaretlenir.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className="text-sm font-medium">
            {done}/{steps.length} tamam
          </span>
          <span className="text-muted transition group-open:rotate-180">▾</span>
        </div>
      </summary>
      <div className="h-1 bg-ivory-2">
        <div className="h-1 bg-charcoal" style={{ width: `${Math.round((done / steps.length) * 100)}%` }} />
      </div>
      <ol className="grid gap-px bg-line md:grid-cols-2 xl:grid-cols-3">
        {steps.map((s, i) => {
          const isNext = i === nextIdx;
          return (
            <li key={s.title} className={cn("flex gap-3 bg-white px-5 py-3", isNext && "bg-ivory")}>
              <span
                className={cn(
                  "mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-medium",
                  s.done ? "bg-teal text-white" : isNext ? "bg-charcoal text-ivory" : "border border-line text-muted",
                )}
                aria-label={s.done ? "Tamamlandı" : undefined}
              >
                {s.done ? "✓" : i + 1}
              </span>
              <div className="min-w-0">
                <Link href={s.href} className={cn("text-sm font-medium hover:text-teal", s.done && "text-muted line-through decoration-line")}>
                  {s.title}
                </Link>
                <p className="text-xs text-muted">{s.detail}</p>
                {isNext && (
                  <Link href={s.href} className="mt-1 inline-block text-xs font-medium text-teal hover:underline">
                    Şimdi yap →
                  </Link>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </details>
  );
}
