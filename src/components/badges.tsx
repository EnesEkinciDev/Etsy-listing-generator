import { Badge } from "@/components/ui";
import type { DataOrigin, LifecycleStatus, QcStatus, VerificationStatus } from "@/lib/domain/types";

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  if (status === "VERIFIED") return <Badge tone="green">Doğrulandı</Badge>;
  if (status === "PENDING_PARTNER") return <Badge tone="amber">Partner onayı bekliyor</Badge>;
  return <Badge tone="burgundy">Doğrulanmadı</Badge>;
}

export function OriginBadge({ origin }: { origin: DataOrigin }) {
  if (origin === "DEMO") return <Badge tone="burgundy">DEMO</Badge>;
  if (origin === "IMPORTED") return <Badge tone="teal">İçe aktarıldı</Badge>;
  return null;
}

export const STATUS_LABELS: Record<LifecycleStatus, string> = {
  DISCOVERED: "Keşfedildi",
  RESEARCHED: "Araştırıldı",
  VALIDATED: "Doğrulandı",
  DESIGN_PENDING: "Tasarım bekliyor",
  DESIGN_GENERATED: "Tasarım üretildi",
  DESIGN_APPROVED: "Tasarım onaylı",
  PRINT_QC_PENDING: "Baskı QC bekliyor",
  MOCKUP_PENDING: "Mockup bekliyor",
  MOCKUP_APPROVED: "Mockup onaylı",
  LISTING_GENERATED: "İlan hazır",
  PRICING_VALIDATED: "Fiyat doğrulandı",
  READY_TO_PUBLISH: "Yayına hazır",
  PUBLISHED: "Yayında",
  TESTING: "Test ediliyor",
  OPTIMIZING: "Optimize ediliyor",
  WINNER: "Kazanan",
  SCALING: "Ölçekleniyor",
  ARCHIVED: "Arşivlendi",
};

export function StatusBadge({ status }: { status: LifecycleStatus }) {
  const tone =
    status === "WINNER" || status === "SCALING"
      ? "gold"
      : status === "PUBLISHED" || status === "TESTING"
        ? "green"
        : status === "ARCHIVED"
          ? "neutral"
          : status === "READY_TO_PUBLISH"
            ? "teal"
            : "neutral";
  return <Badge tone={tone}>{STATUS_LABELS[status]}</Badge>;
}

export function QcBadge({ status }: { status: QcStatus }) {
  const map = {
    NOT_STARTED: ["neutral", "QC başlamadı"],
    PENDING: ["amber", "QC bekliyor"],
    PASSED: ["green", "QC geçti"],
    FAILED: ["burgundy", "QC başarısız"],
    NEEDS_REVIEW: ["amber", "İnceleme gerekli"],
  } as const;
  const [tone, label] = map[status];
  return <Badge tone={tone}>{label}</Badge>;
}
