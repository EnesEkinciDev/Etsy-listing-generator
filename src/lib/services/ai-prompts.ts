import "server-only";
import type { Repository } from "@/lib/data/repository";
import { resolveInstructions, type AiPrompt, type PromptKey } from "@/lib/domain/ai-prompts";
import type { BusinessType } from "@/lib/domain/shops";

/**
 * Etkin mağazanın kayıtlı prompt'u. Tablo henüz yoksa (migration uygulanmadı)
 * null döner; çağıran varsayılanı kullanır.
 */
export async function getStoredPrompt(repo: Repository, key: PromptKey = "LISTING"): Promise<AiPrompt | null> {
  try {
    const [row] = await repo.list("aiPrompts", { where: { promptKey: key }, limit: 1 });
    return row ?? null;
  } catch {
    return null;
  }
}

/** AI katmanının kullanacağı talimat: kayıtlıysa o, değilse mağaza tipinin varsayılanı. */
export async function getListingInstructions(repo: Repository, businessType: BusinessType): Promise<string> {
  return resolveInstructions(await getStoredPrompt(repo, "LISTING"), businessType, "LISTING");
}
