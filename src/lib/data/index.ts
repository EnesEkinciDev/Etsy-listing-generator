import "server-only";
import { cache } from "react";
import { requireUser } from "@/lib/auth/session";
import { backendMode, env } from "@/lib/config/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { LocalRepository } from "./local-repository";
import type { Repository } from "./repository";
import { SupabaseRepository } from "./supabase-repository";
import { getActiveShop, localShopFile } from "./shops";
import { LocalStorage, SupabaseStorage, type StorageAdapter } from "@/lib/storage";
import path from "node:path";

const locals = new Map<string, LocalRepository>();

/**
 * İstek başına depo. Oturum zorunludur (requireUser); oturum yoksa /login'e
 * yönlendirir. Depo her zaman ETKİN MAĞAZAYA bağlıdır (bkz. shops.ts); bir
 * mağazanın verisi diğerinden okunamaz.
 */
export const getRepository = cache(async (): Promise<Repository> => {
  const user = await requireUser();
  const shop = await getActiveShop();
  if (backendMode() === "local") {
    let repo = locals.get(shop.id);
    if (!repo) {
      repo = new LocalRepository(env().DATA_DIR, {
        fileName: localShopFile(shop.id),
        businessType: shop.businessType,
        skuPrefix: shop.skuPrefix,
        shopName: shop.name,
      });
      locals.set(shop.id, repo);
    }
    return repo;
  }
  const sb = await createSupabaseServerClient();
  const repo = new SupabaseRepository(sb, shop.id, user.id);
  await repo.ensureDefaults(shop.businessType, shop.name);
  return repo;
});

/** `artwork`: kaynak/baskı dosyaları; `mockups`: oda görselleri ve mockup çıktıları. */
export const getStorage = cache(async (bucket: "artwork" | "mockups" = "artwork"): Promise<StorageAdapter> => {
  const repo = await getRepository();
  if (repo instanceof SupabaseRepository) return new SupabaseStorage(await createSupabaseServerClient(), repo.workspaceId, bucket);
  return new LocalStorage(path.resolve(env().DATA_DIR, "storage"));
});

export async function audit(action: string, entityType: string, entityId: string | null, details: Record<string, unknown> = {}) {
  const user = await requireUser();
  const repo = await getRepository();
  await repo.logActivity({ actor: user.label, action, entityType, entityId, details });
}
