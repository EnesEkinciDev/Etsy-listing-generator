"use server";
/**
 * AI promptları: mağaza başına düzenlenebilir AI ilan talimatı. Sayfa iki
 * mağazayı birlikte gösterdiği için eylem mağaza kimliğini açıkça alır.
 * Yalnızca o mağazada “Prompt yönetimi” yetkisi olan (veya sahip) yazar; RLS de aynı kuralı uygular.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getMemberAccessForShop } from "@/lib/auth/access";
import { requireUser } from "@/lib/auth/session";
import { getRepositoryForShop } from "@/lib/data";
import { hasPermission } from "@/lib/domain/access";
import { PROMPT_KEYS, PROMPT_MAX_LENGTH, PROMPT_MIN_LENGTH } from "@/lib/domain/ai-prompts";
import { formObject, zodFieldErrors } from "@/lib/forms";
import { getStoredPrompt } from "@/lib/services/ai-prompts";
import { listShops } from "@/lib/data/shops";
import { LATEST_WALLPAPER_PLAYBOOK, WALLPAPER_PLAYBOOK_VERSION_IDS, type WallpaperPlaybookVersion } from "@/lib/domain/wallpaper-playbook";
import { figureSettingsOf } from "@/lib/domain/figures";
import { FIGURE_PLAYBOOK_VERSION_IDS, LATEST_FIGURE_PLAYBOOK, type FigurePlaybookVersion } from "@/lib/domain/figure-playbook";
import type { ActionState } from "./products";

const schema = z.object({
  promptKey: z.enum(PROMPT_KEYS),
  instructions: z
    .string()
    .transform((s) => s.replace(/\r\n/g, "\n").trim())
    .pipe(
      z
        .string()
        .min(PROMPT_MIN_LENGTH, `Talimat en az ${PROMPT_MIN_LENGTH} karakter olmalı.`)
        .max(PROMPT_MAX_LENGTH, `Talimat en fazla ${PROMPT_MAX_LENGTH} karakter olabilir.`),
    ),
});

const missingTable = (msg: string) => /ai_prompts|does not exist|schema cache/.test(msg);
const MIGRATION_MSG = "Kaydedilemedi: veritabanı güncellemesi henüz uygulanmamış.";
const DENIED = "Bu mağazanın promptunu düzenlemek için “Prompt yönetimi” yetkisi gerekir. Mağaza sahibi Yönetim → Ekip ve yetkiler'den verebilir.";

/** Mağaza + yetki kontrolü; yetkiliyse o mağazanın deposu. */
async function promptRepo(shopId: string) {
  if (!z.string().min(1).max(64).safeParse(shopId).success) return { error: "Geçersiz mağaza." } as const;
  const access = await getMemberAccessForShop(shopId);
  if (!hasPermission(access, "prompt-management")) return { error: DENIED } as const;
  const repo = await getRepositoryForShop(shopId);
  if (!repo) return { error: "Mağaza bulunamadı." } as const;
  return { repo, error: null } as const;
}

export async function saveAiPromptAction(shopId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const r = await promptRepo(shopId);
  if (r.error !== null) return { error: r.error };
  const p = schema.safeParse(formObject(fd));
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const me = await requireUser();
  const existing = await getStoredPrompt(r.repo, p.data.promptKey);
  try {
    if (existing) await r.repo.update("aiPrompts", existing.id, { instructions: p.data.instructions, updatedBy: me.label });
    else await r.repo.insert("aiPrompts", [{ promptKey: p.data.promptKey, instructions: p.data.instructions, updatedBy: me.label }]);
  } catch (e) {
    const msg = (e as Error).message;
    return { error: missingTable(msg) ? MIGRATION_MSG : `Kaydedilemedi: ${msg}` };
  }
  // Etkinlik kaydı promptun ait olduğu mağazaya yazılır.
  await r.repo.logActivity({
    actor: me.label,
    action: "ai_prompt.save",
    entityType: "ai_prompt",
    entityId: p.data.promptKey,
    details: { length: p.data.instructions.length, previousLength: existing?.instructions.length ?? null },
  });
  revalidatePath("/prompts");
  return { ok: "Talimat kaydedildi. Bir sonraki “AI ile oluştur” bu talimatı kullanır." };
}

export async function resetAiPromptAction(shopId: string, fd: FormData): Promise<void> {
  const r = await promptRepo(shopId);
  if (r.error !== null) return;
  const key = z.enum(PROMPT_KEYS).safeParse(fd.get("promptKey"));
  if (!key.success) return;
  const existing = await getStoredPrompt(r.repo, key.data);
  if (!existing) return;
  await r.repo.remove("aiPrompts", existing.id);
  const me = await requireUser();
  await r.repo.logActivity({ actor: me.label, action: "ai_prompt.reset", entityType: "ai_prompt", entityId: key.data, details: { previousLength: existing.instructions.length } });
  revalidatePath("/prompts");
}

const versionSchema = z.object({ playbookVersion: z.enum(FIGURE_PLAYBOOK_VERSION_IDS as [FigurePlaybookVersion, ...FigurePlaybookVersion[]]) });

/**
 * 3D figür kural seti sürümünü seçer (mağaza başına). Önceki sürüme dönmek için de
 * kullanılır; hiçbir sürüm silinmez. Yalnızca figür mağazası ve “Prompt yönetimi” yetkisi.
 */
export async function saveFigurePlaybookVersionAction(shopId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const r = await promptRepo(shopId);
  if (r.error !== null) return { error: r.error };
  const p = versionSchema.safeParse(formObject(fd));
  if (!p.success) return { error: "Geçersiz kural seti sürümü." };
  const shop = (await listShops()).find((s) => s.id === shopId);
  if (shop?.businessType !== "FIGURE_3D") return { error: "Kural seti yalnızca 3D figür mağazalarında seçilir." };
  const me = await requireUser();
  const brand = await r.repo.getBrandSettings();
  const current = figureSettingsOf(brand);
  const previous = current.playbookVersion ?? null;
  // En güncel sürüm seçilirse null saklanır: sonraki sürümler otomatik gelir.
  const next = p.data.playbookVersion === LATEST_FIGURE_PLAYBOOK ? null : p.data.playbookVersion;
  await r.repo.updateBrandSettings({ ...brand, figureSettings: { ...current, playbookVersion: next } });
  await r.repo.logActivity({
    actor: me.label,
    action: "figure_playbook.version",
    entityType: "brand_settings",
    entityId: shopId,
    details: { previous, next: p.data.playbookVersion },
  });
  revalidatePath("/prompts");
  revalidatePath("/products", "layout");
  return { ok: `Kural seti ${p.data.playbookVersion} olarak ayarlandı.` };
}

const wallpaperVersionSchema = z.object({
  wallpaperPlaybookVersion: z.enum(WALLPAPER_PLAYBOOK_VERSION_IDS as [WallpaperPlaybookVersion, ...WallpaperPlaybookVersion[]]),
});

/**
 * Duvar kâğıdı kural seti sürümünü seçer (mağaza başına). “vf-legacy” önceki düzene döner:
 * AI ilan talimatı eski varsayılana, komut paneli kapanır. Hiçbir sürüm silinmez.
 */
export async function saveWallpaperPlaybookVersionAction(shopId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const r = await promptRepo(shopId);
  if (r.error !== null) return { error: r.error };
  const p = wallpaperVersionSchema.safeParse(formObject(fd));
  if (!p.success) return { error: "Geçersiz kural seti sürümü." };
  const shop = (await listShops()).find((s) => s.id === shopId);
  if (shop?.businessType !== "WALLPAPER_POD") return { error: "Bu kural seti yalnızca duvar kâğıdı mağazalarında seçilir." };
  const me = await requireUser();
  const brand = await r.repo.getBrandSettings();
  const previous = brand.wallpaperPlaybookVersion ?? null;
  const next = p.data.wallpaperPlaybookVersion === LATEST_WALLPAPER_PLAYBOOK ? null : p.data.wallpaperPlaybookVersion;
  await r.repo.updateBrandSettings({ ...brand, wallpaperPlaybookVersion: next });
  await r.repo.logActivity({
    actor: me.label,
    action: "wallpaper_playbook.version",
    entityType: "brand_settings",
    entityId: shopId,
    details: { previous, next: p.data.wallpaperPlaybookVersion },
  });
  revalidatePath("/prompts");
  revalidatePath("/listings", "layout");
  return { ok: `Kural seti ${p.data.wallpaperPlaybookVersion} olarak ayarlandı.` };
}
