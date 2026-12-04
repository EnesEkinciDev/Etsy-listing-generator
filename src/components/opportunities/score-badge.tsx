import { Badge } from "@/components/ui";
import { CLASS_LABELS, type OpportunityClass } from "@/lib/domain/scoring";

export function ScoreBadge({ score, classification, provisional }: { score: number | null; classification: string | null; provisional: boolean }) {
  if (score === null) return <Badge>Skorlanmadı</Badge>;
  const cls = classification as OpportunityClass | null;
  const tone = cls === "PRIORITY_CANDIDATE" ? "gold" : cls === "HIGH_POTENTIAL" ? "green" : cls === "CONTROLLED_TEST" ? "teal" : cls === "RESEARCH_REQUIRED" ? "amber" : "neutral";
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Badge tone={tone}>
        {score} · {cls ? CLASS_LABELS[cls] : "—"}
      </Badge>
      {provisional && <Badge tone="amber">Geçici</Badge>}
    </span>
  );
}
