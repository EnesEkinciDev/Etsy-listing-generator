import "server-only";
import type { Repository } from "@/lib/data/repository";
import type { QcResult } from "@/lib/domain/research";

/** Bir artwork'ün en son otomatik QC çalıştırmasının sonuçları (runId ile gruplanır). */
export async function latestQcRun(repo: Repository, artworkId: string): Promise<QcResult[]> {
  const rows = await repo.list("qcResults", { where: { artworkAssetId: artworkId }, limit: 500 });
  const auto = rows.filter((r) => r.details.runId);
  const runId = auto[0]?.details.runId;
  return runId ? auto.filter((r) => r.details.runId === runId) : [];
}

/** En son görsel kontrol kaydı. */
export async function latestVisualReview(repo: Repository, artworkId: string): Promise<QcResult | null> {
  const [r] = await repo.list("qcResults", { where: { artworkAssetId: artworkId, checkName: "VISUAL_REVIEW" }, limit: 1 });
  return r ?? null;
}
