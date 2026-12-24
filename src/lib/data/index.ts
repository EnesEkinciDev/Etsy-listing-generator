import "server-only";
import { cache } from "react";
import { requireUser } from "@/lib/auth/session";
import { backendMode, env } from "@/lib/config/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { LocalRepository } from "./local-repository";
import type { Repository } from "./repository";
import { SupabaseRepository } from "./supabase-repository";
import { findLocalShopByType, getActiveShop, listShops, localShopFile } from "./shops";
import type { Shop } from "@/lib/domain/shops";
import { LocalStorage, SupabaseStorage, type StorageAdapter } from "@/lib/storage";
import path from "node:path";
import { normalizeFeeSchedule } from "@/lib/domain/defaults";
import type { FeeSchedule } from "@/lib/domain/types";
import { getPlatformDefault } from "./platform-defaults";

const locals = new Map<string, LocalRepository>();

/**
 * İstek başına depo. Oturum zorunludur (requireUser); oturum yoksa /login'e
 * yönlendirir. Depo her zaman ETKİN MAĞAZAYA bağlıdır (bkz. shops.ts); bir
 * mağazanın verisi diğerinden okunamaz.
 */
export const getRepository = cache(async (): Promise<Repository> => repositoryFor(await getActiveShop()));

/**
 * Etkin olmayan bir mağazanın deposu (ör. iki mağazanın AI promptlarını aynı
 * sayfada göstermek için). Yalnızca kullanıcının üye olduğu mağazalar; Supabase'de
 * RLS yine mağaza üyeliğine göre sınırlar.
 */
export const getRepositoryForShop = cache(async (shopId: string): Promise<Repository | null> => {
  const shop = (await listShops()).find((s) => s.id === shopId);
  return shop ? repositoryFor(shop) : null;
});

function localRepository(shop: Shop): LocalRepository {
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

/**
 * Yalnızca yerel modda, oturumsuz herkese açık başvuru formu için: iş modeline
 * göre ilk mağazanın deposu. Supabase modunda başvuru submit_client_application()
 * veritabanı fonksiyonuyla eklenir; bu fonksiyon kullanılmaz.
 */
export async function localRepositoryForPublicApplication(businessType: Shop["businessType"]): Promise<LocalRepository | null> {
  if (backendMode() !== "local") return null;
  const shop = await findLocalShopByType(businessType);
  return shop ? localRepository(shop) : null;
}

async function repositoryFor(shop: Shop): Promise<Repository> {
  const user = await requireUser();
  if (backendMode() === "local") return inheritPlatformFees(localRepository(shop));
  const sb = await createSupabaseServerClient();
  const repo = new SupabaseRepository(sb, shop.id, user.id);
  await repo.ensureDefaults(shop.businessType, shop.name);
  return inheritPlatformFees(repo);
}

const PATCHED = Symbol("platformFees");

/**
 * Ücret tablosu mirası: mağaza kendi tablosunu kaydetmediyse (marka ayarı feeSource ≠ OWN)
 * ve platform varsayılanı varsa, etkin ücret tablosu platformunkidir. Bütün fiyat/kâr
 * hesapları getActiveFeeSchedule() üzerinden geçtiği için tek noktada uygulanır.
 * Kaydetme (saveFeeSchedule) her zaman mağazanın kendi tablosuna yazar.
 */
function inheritPlatformFees<R extends Repository>(repo: R): R {
  const r = repo as R & { [PATCHED]?: true };
  if (r[PATCHED]) return repo;
  const own = repo.getActiveFeeSchedule.bind(repo);
  r.getActiveFeeSchedule = async () => {
    const [mine, brand, platform] = await Promise.all([own(), repo.getBrandSettings(), getPlatformDefault<FeeSchedule>("FEE_SCHEDULE", "ALL")]);
    if (brand.feeSource === "OWN" || !platform) return mine;
    return { ...normalizeFeeSchedule(platform.value), id: mine.id, fromPlatform: true };
  };
  r[PATCHED] = true;
  return repo;
}

/** `artwork`: kaynak/baskı dosyaları; `mockups`: oda görselleri ve mockup çıktıları. */
export const getStorage = cache(async (bucket: "artwork" | "mockups" = "artwork"): Promise<StorageAdapter> => {
  const repo = await getRepository();
  if (repo instanceof SupabaseRepository) return new SupabaseStorage(await createSupabaseServerClient(), repo.workspaceId, bucket);
  return new LocalStorage(path.resolve(env().DATA_DIR, "storage"));
});

/** `target`: etkin mağaza dışındaki bir mağazada yapılan işlem o mağazanın kaydına yazılır. */
export async function audit(action: string, entityType: string, entityId: string | null, details: Record<string, unknown> = {}, target?: Repository) {
  const user = await requireUser();
  const repo = target ?? (await getRepository());
  await repo.logActivity({ actor: user.label, action, entityType, entityId, details });
}
