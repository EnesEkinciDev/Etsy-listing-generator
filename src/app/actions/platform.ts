"use server";
/**
 * Platform varsayılanları (ana ayarlar): platform yöneticisi belirler, kendi değerini
 * kaydetmemiş her mağazaya yansır. Mağaza tarafında "platform varsayılanına dön".
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getMemberAccessForShop, requireAnyModule } from "@/lib/auth/access";
import { audit, getRepository, getRepositoryForShop } from "@/lib/data";
import { clearPlatformDefault, setPlatformDefault } from "@/lib/data/platform-defaults";
import { listShops } from "@/lib/data/shops";
import { hasPermission } from "@/lib/domain/access";
import { BUSINESS_TYPES } from "@/lib/domain/shops";
import { isPlatformAdmin } from "@/lib/services/applications";
import { getEffectivePrompt } from "@/lib/services/ai-prompts";
import type { ActionState } from "./products";

const NOT_ADMIN = "Bu işlem yalnızca platform yöneticisine açık.";
const shopIdSchema = z.string().min(1).max(64);

/** Açık mağazanın KENDİ ücret tablosunu platform varsayılanı yapar. */
export async function setPlatformFeesFromShopAction(_: ActionState, _fd: FormData): Promise<ActionState> {
  void _fd;
  if (!(await isPlatformAdmin())) return { error: NOT_ADMIN };
  await requireAnyModule("settings");
  const repo = await getRepository();
  const { fromPlatform, id: _id, ...fees } = await repo.getActiveFeeSchedule();
  void _id;
  if (fromPlatform) return { error: "Bu mağaza zaten platform ücret tablosunu kullanıyor. Önce mağazanın kendi tablosunu kaydedin." };
  try {
    await setPlatformDefault("FEE_SCHEDULE", "ALL", fees as unknown as Record<string, unknown>);
  } catch (e) {
    return { error: `Kaydedilemedi: ${(e as Error).message}` };
  }
  // Tabloyu veren mağaza da bundan sonra platform tablosunu kullanır (aynı değerler, tek kaynak).
  const brand = await repo.getBrandSettings();
  if (brand.feeSource !== "PLATFORM") await repo.updateBrandSettings({ ...brand, feeSource: "PLATFORM" });
  await audit("platform.fees.set", "platform_default", "FEE_SCHEDULE", { verification: fees.verification, source: fees.source });
  revalidatePath("/", "layout");
  return { ok: "Ücret tablosu platform varsayılanı oldu. Kendi tablosu olmayan bütün mağazalar artık bunu kullanır." };
}

/** Mağaza: kendi ücret tablosunu bırakıp platform varsayılanını kullanır. */
export async function usePlatformFeesAction(): Promise<void> {
  await requireAnyModule("settings");
  const repo = await getRepository();
  const brand = await repo.getBrandSettings();
  if (brand.feeSource === "PLATFORM") return;
  await repo.updateBrandSettings({ ...brand, feeSource: "PLATFORM" });
  await audit("settings.fees.inherit", "fee_schedule", null, {});
  revalidatePath("/settings/production");
}

/** Bir mağazanın etkin AI ilan talimatını o iş modelinin platform varsayılanı yapar. */
export async function setPlatformPromptFromShopAction(shopId: string): Promise<void> {
  if (!(await isPlatformAdmin()) || !shopIdSchema.safeParse(shopId).success) return;
  const shop = (await listShops()).find((s) => s.id === shopId);
  const access = await getMemberAccessForShop(shopId);
  if (!shop || !hasPermission(access, "prompt-management")) return;
  const repo = await getRepositoryForShop(shopId);
  if (!repo) return;
  const effective = await getEffectivePrompt(repo, shop.businessType);
  await setPlatformDefault("LISTING_PROMPT", shop.businessType, { instructions: effective.instructions });
  await audit("platform.prompt.set", "platform_default", `LISTING_PROMPT:${shop.businessType}`, { fromShop: shop.name, length: effective.instructions.length });
  revalidatePath("/prompts");
  revalidatePath("/ana-panel", "layout");
}

const scopeSchema = z.object({ key: z.enum(["LISTING_PROMPT", "FEE_SCHEDULE"]), scope: z.enum(["ALL", ...BUSINESS_TYPES]) });

/** Platform varsayılanını kaldırır: mağazalar kendi değerine ya da sistem varsayılanına döner. */
export async function clearPlatformDefaultAction(fd: FormData): Promise<void> {
  if (!(await isPlatformAdmin())) return;
  const p = scopeSchema.safeParse({ key: fd.get("key"), scope: fd.get("scope") });
  if (!p.success) return;
  await clearPlatformDefault(p.data.key, p.data.scope);
  await audit("platform.default.clear", "platform_default", `${p.data.key}:${p.data.scope}`, {});
  revalidatePath("/", "layout");
}
