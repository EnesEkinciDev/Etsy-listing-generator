import "server-only";
import type { Repository } from "@/lib/data/repository";
import { PROMPT_MIN_LENGTH, resolveInstructions, type AiPrompt, type PromptKey } from "@/lib/domain/ai-prompts";
import type { BusinessType } from "@/lib/domain/shops";
import { getPlatformDefault } from "@/lib/data/platform-defaults";
import { pickSetting, type SettingSource } from "@/lib/domain/platform-defaults";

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

/**
 * Etkin AI ilan talimatı ve kaynağı. Miras zinciri: mağazanın kendi talimatı →
 * platform yöneticisinin varsayılanı (iş modeline göre) → kodda tanımlı sistem varsayılanı.
 */
export async function getEffectivePrompt(repo: Repository, businessType: BusinessType): Promise<{ instructions: string; source: SettingSource; stored: AiPrompt | null }> {
  const [stored, platform, brand] = await Promise.all([
    getStoredPrompt(repo, "LISTING"),
    getPlatformDefault<{ instructions?: string }>("LISTING_PROMPT", businessType),
    repo.getBrandSettings().catch(() => null),
  ]);
  const valid = (t: string) => t.trim().length >= PROMPT_MIN_LENGTH;
  const picked = pickSetting(stored?.instructions ?? null, platform?.value.instructions ?? null, resolveInstructions(null, businessType, "LISTING", brand?.wallpaperPlaybookVersion ?? null), valid);
  return { instructions: picked.value.trim(), source: picked.source, stored };
}

/** AI katmanının kullanacağı talimat (bkz. getEffectivePrompt). */
export async function getListingInstructions(repo: Repository, businessType: BusinessType): Promise<string> {
  return (await getEffectivePrompt(repo, businessType)).instructions;
}
