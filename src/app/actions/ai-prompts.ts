"use server";
/**
 * Yönetim → AI promptları: mağaza başına düzenlenebilir AI ilan talimatı.
 * Yalnızca mağaza sahibi (OWNER) yazar; RLS de aynı kuralı uygular.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/access";
import { requireUser } from "@/lib/auth/session";
import { audit, getRepository } from "@/lib/data";
import { PROMPT_KEYS, PROMPT_MAX_LENGTH, PROMPT_MIN_LENGTH } from "@/lib/domain/ai-prompts";
import { formObject, zodFieldErrors } from "@/lib/forms";
import { getStoredPrompt } from "@/lib/services/ai-prompts";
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
const MIGRATION_MSG = "Kaydedilemedi: veritabanı güncellemesi (20261212000001) henüz uygulanmamış.";

export async function saveAiPromptAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = schema.safeParse(formObject(fd));
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const me = await requireUser();
  const repo = await getRepository();
  const existing = await getStoredPrompt(repo, p.data.promptKey);
  try {
    if (existing) await repo.update("aiPrompts", existing.id, { instructions: p.data.instructions, updatedBy: me.label });
    else await repo.insert("aiPrompts", [{ promptKey: p.data.promptKey, instructions: p.data.instructions, updatedBy: me.label }]);
  } catch (e) {
    const msg = (e as Error).message;
    return { error: missingTable(msg) ? MIGRATION_MSG : `Kaydedilemedi: ${msg}` };
  }
  await audit("ai_prompt.save", "ai_prompt", p.data.promptKey, { length: p.data.instructions.length, previousLength: existing?.instructions.length ?? null });
  revalidatePath("/admin/prompts");
  return { ok: "Talimat kaydedildi. Bir sonraki “AI ile oluştur” bu talimatı kullanır." };
}

export async function resetAiPromptAction(fd: FormData): Promise<void> {
  await requireAdmin();
  const key = z.enum(PROMPT_KEYS).safeParse(fd.get("promptKey"));
  if (!key.success) return;
  const repo = await getRepository();
  const existing = await getStoredPrompt(repo, key.data);
  if (!existing) return;
  await repo.remove("aiPrompts", existing.id);
  await audit("ai_prompt.reset", "ai_prompt", key.data, { previousLength: existing.instructions.length });
  revalidatePath("/admin/prompts");
}
