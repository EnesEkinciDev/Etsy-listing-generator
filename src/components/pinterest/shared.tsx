import { Badge } from "@/components/ui";
import { PIN_STATUS_LABELS, SCHEDULE_TZ, type PinStatus } from "@/lib/domain/pinterest";

const TONE: Record<PinStatus, "neutral" | "teal" | "green" | "amber" | "burgundy" | "gold"> = {
  DRAFT: "neutral",
  APPROVED: "teal",
  SCHEDULED: "amber",
  PUBLISHED: "green",
  FAILED: "burgundy",
  ARCHIVED: "neutral",
};

export function PinStatusBadge({ status }: { status: PinStatus }) {
  return (
    <Badge tone={TONE[status]} data-testid="pin-status">
      {PIN_STATUS_LABELS[status]}
    </Badge>
  );
}

/** ABD Doğu saati (pinlerin hedef kitlesi) ve Türkiye saati birlikte. */
export function fmtWhen(iso: string | null | undefined) {
  if (!iso) return "—";
  const d = new Date(iso);
  const et = d.toLocaleString("tr-TR", { timeZone: SCHEDULE_TZ, day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  const tr = d.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" });
  return `${et} ET (TR ${tr})`;
}

export const fmtPct = (n: number | null) => (n === null ? <span className="text-muted">Veri yok</span> : `%${(n * 100).toFixed(2)}`);

/** datetime-local alanı için ET yerel değer (YYYY-MM-DDTHH:mm). */
export function etInputValue(iso: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: SCHEDULE_TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date(iso))
      .filter((x) => x.type !== "literal")
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
