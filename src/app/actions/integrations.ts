"use server";
import { requireAnyModule } from "@/lib/auth/access";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { audit } from "@/lib/data";
import { INTEGRATION_KEYS, FIELD_NAMES, getDefinition, validateFieldValue } from "@/lib/integrations/catalog";
import { getSecretContext, removeIntegrationValue, storeIntegrationValue } from "@/lib/integrations";
import type { ActionState } from "./products";

/**
 * Entegrasyon anahtarlarını kaydeder. Boş bırakılan alan değiştirilmez.
 * Değerler şifrelenerek saklanır; aktivite kaydına yalnızca alan ADLARI yazılır.
 */
export async function saveIntegrationAction(_: ActionState, formData: FormData): Promise<ActionState> {
  await requireAnyModule("settings");
  const user = await requireUser();
  const parsed = z.enum(INTEGRATION_KEYS).safeParse(formData.get("integration"));
  if (!parsed.success) return { error: "Geçersiz entegrasyon." };
  const def = getDefinition(parsed.data);

  const ctx = await getSecretContext();
  if (ctx.disabledReason && ctx.accountDisabledReason) return { error: ctx.disabledReason };

  const updates: { name: string; value: string }[] = [];
  const fieldErrors: Record<string, string> = {};
  for (const f of def.fields) {
    const raw = formData.get(f.name);
    if (typeof raw !== "string" || raw.trim() === "") continue;
    const err = validateFieldValue(f, raw);
    if (err) fieldErrors[f.name] = err;
    else updates.push({ name: f.name, value: raw.trim() });
  }
  if (Object.keys(fieldErrors).length) return { error: "Bazı alanlar geçersiz.", fieldErrors };
  if (updates.length === 0) return { error: "Kaydedilecek yeni değer girilmedi. Boş bırakılan alanlar değiştirilmez." };

  try {
    for (const u of updates) await storeIntegrationValue(u.name, u.value, user.label);
  } catch (e) {
    return { error: (e as Error).message };
  }
  await audit("integration.secret.set", "integration", def.key, { fields: updates.map((u) => u.name) });
  revalidatePath("/settings/integrations");
  return { ok: `${def.name}: ${updates.length} alan kaydedildi. Canlı bağlantı henüz test edilmedi.` };
}

export async function deleteIntegrationValueAction(name: string): Promise<ActionState> {
  await requireAnyModule("settings");
  await requireUser();
  if (!FIELD_NAMES.has(name)) return { error: "Geçersiz alan." };
  try {
    await removeIntegrationValue(name);
  } catch (e) {
    return { error: (e as Error).message };
  }
  await audit("integration.secret.delete", "integration", name, { fields: [name] });
  revalidatePath("/settings/integrations");
  return { ok: "Silindi." };
}
