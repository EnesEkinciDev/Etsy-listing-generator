import "server-only";
import type { Repository } from "@/lib/data/repository";

export async function loadEvidenceOptions(repo: Repository) {
  const [evidence, keywords, trends, listings, competitors] = await Promise.all([
    repo.list("marketResearch", { limit: 500 }),
    repo.list("keywords", { limit: 500 }),
    repo.list("pinterestTrends", { limit: 500 }),
    repo.list("competitorListings", { limit: 500 }),
    repo.list("competitors", { limit: 500 }),
  ]);
  return { evidence, keywords, trends, listings, competitors };
}
