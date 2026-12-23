import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { requireUser } from "@/lib/auth/session";
import { backendMode, env } from "@/lib/config/env";
import { BUSINESS_TYPES, figureFirst, type BusinessType, type Shop } from "@/lib/domain/shops";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Mağaza (workspace) seçimi. Etkin mağaza `vf_shop` çerezinde tutulur ve her
 * istekte kullanıcının üyeliğine karşı doğrulanır; geçersizse ilk mağaza kullanılır.
 * Supabase modunda mağazalar = kullanıcının üye olduğu workspace'ler (RLS).
 * Yerel modda DATA_DIR/shops.json; varsayılan mağaza "default" her zaman vardır.
 */

export const SHOP_COOKIE = "vf_shop";
export const DEFAULT_LOCAL_SHOP_ID = "default";

const DEFAULT_LOCAL_SHOP: Shop = {
  id: DEFAULT_LOCAL_SHOP_ID,
  name: "Vesper Fern Art Co.",
  businessType: "WALLPAPER_POD",
  skuPrefix: "VF",
  createdAt: new Date(0).toISOString(),
};

const asBusinessType = (v: unknown): BusinessType => (BUSINESS_TYPES.includes(v as BusinessType) ? (v as BusinessType) : "WALLPAPER_POD");

// ───────────────────────────── Yerel kayıt ─────────────────────────────

const registryFile = () => path.resolve(env().DATA_DIR, "shops.json");
let registryQueue: Promise<unknown> = Promise.resolve();

async function readRegistry(): Promise<Shop[]> {
  try {
    const data = JSON.parse(await readFile(registryFile(), "utf8")) as { shops?: Shop[] };
    return data.shops ?? [];
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
}

export function localShopFile(id: string) {
  if (id === DEFAULT_LOCAL_SHOP_ID) return "local-db.json";
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("Geçersiz mağaza kimliği.");
  return `local-db.${id}.json`;
}

/** Yerel mod: iş modeline göre ilk mağaza (oturum gerektirmez; yalnızca herkese açık başvuru için). */
export async function findLocalShopByType(type: BusinessType): Promise<Shop | null> {
  const all = [DEFAULT_LOCAL_SHOP, ...(await readRegistry())];
  return all.find((s) => s.businessType === type) ?? null;
}

// ───────────────────────────── Ortak API ─────────────────────────────

export const listShops = cache(async (): Promise<Shop[]> => {
  const user = await requireUser();
  if (backendMode() === "local") return [DEFAULT_LOCAL_SHOP, ...(await readRegistry())].map((s) => ({ ...s, own: true }));

  const sb = await createSupabaseServerClient();
  let res = await sb.from("workspaces").select("id, name, business_type, sku_prefix, created_at").order("created_at");
  if (res.error && /business_type|sku_prefix/.test(res.error.message)) {
    // Çoklu mağaza migration'ı henüz uygulanmamış: tek mağaza, duvar kâğıdı varsayılır.
    res = (await sb.from("workspaces").select("id, name, created_at").order("created_at")) as typeof res;
  }
  if (res.error) throw new Error(`Veritabanı hatası: ${res.error.message}`);
  const rows = (res.data ?? []) as Record<string, unknown>[];
  if (rows.length === 0) {
    // Müşteri portalı kullanıcıları hiçbir mağazanın üyesi değildir: kendilerine mağaza açılmaz, portala gider.
    const portal = await sb.from("client_users").select("client_id").limit(1);
    if (!portal.error && (portal.data ?? []).length > 0) redirect("/portal");
    // Mağazası olmayan hesap (mağazasız davet edilen kullanıcı ya da ilk kurulum): kendi mağazasını kurar.
    redirect("/kurulum");
  }
  // Platform yöneticisi RLS ile tüm mağazaları görür; kendi üyelikleri ayrıca işaretlenir.
  const mine = await sb.from("workspace_members").select("workspace_id").eq("user_id", user.id);
  const ownIds = new Set((mine.data ?? []).map((m) => m.workspace_id as string));
  return rows.map((r) => ({
    id: r.id as string,
    name: r.name as string,
    businessType: asBusinessType(r.business_type),
    skuPrefix: (r.sku_prefix as string | undefined) ?? "VF",
    createdAt: r.created_at as string,
    // Üyelik sorgusu başarısızsa (eski şema) her mağaza "kendi" sayılır.
    own: mine.error ? true : ownIds.has(r.id as string),
  }));
});

export const getActiveShop = cache(async (): Promise<Shop> => {
  const shops = figureFirst(await listShops());
  const wanted = (await cookies()).get(SHOP_COOKIE)?.value;
  const pinned = backendMode() === "supabase" ? env().SUPABASE_WORKSPACE_ID : undefined;
  // Çerez yoksa kullanıcının kendi mağazası açılır (yönetici müşteri mağazasına yalnızca seçerek girer).
  return shops.find((s) => s.id === wanted) ?? shops.find((s) => s.id === pinned) ?? shops.find((s) => s.own) ?? shops[0];
});

/** Hesap düzeyindeki ortak ayarların (ör. Etsy uygulama anahtarı) tutulduğu mağaza: kullanıcının kendi en eski mağazası. */
export const getPrimaryShop = cache(async (): Promise<Shop> => {
  const shops = await listShops();
  return shops.find((s) => s.own) ?? shops[0];
});

/** Etkin mağaza, platform yöneticisinin destek için açtığı bir müşteri mağazası mı. */
export const isSupportView = cache(async (): Promise<boolean> => (await getActiveShop()).own === false);

export interface NewShopInput {
  name: string;
  businessType: BusinessType;
  skuPrefix: string;
}

/**
 * İlk mağaza (Supabase): mağazasız davet edilen kullanıcı ya da sistemin ilk kurulumu.
 * Yetki veritabanında: create_first_shop() yalnızca platform hesabına (veya hiç mağaza
 * yokken) izin verir.
 */
export async function createFirstShop(input: NewShopInput): Promise<string> {
  await requireUser();
  const sb = await createSupabaseServerClient();
  const created = await sb.rpc("create_first_shop", { p_name: input.name, p_business_type: input.businessType, p_sku_prefix: input.skuPrefix });
  if (created.error) throw new Error(created.error.message);
  return created.data as string;
}

/** Kullanıcının üye olduğu mağaza sayısı (listShops'un aksine yönlendirmez). */
export async function countMyShops(): Promise<number> {
  await requireUser();
  if (backendMode() === "local") return 1;
  const sb = await createSupabaseServerClient();
  const { count, error } = await sb.from("workspaces").select("id", { count: "exact", head: true });
  if (error) throw new Error(`Veritabanı hatası: ${error.message}`);
  return count ?? 0;
}

export async function createShop(input: NewShopInput): Promise<Shop> {
  await requireUser();
  if (backendMode() === "local") {
    const run = registryQueue.then(async () => {
      const shops = await readRegistry();
      const all = [DEFAULT_LOCAL_SHOP, ...shops];
      if (all.some((s) => s.name.toLowerCase() === input.name.toLowerCase())) throw new Error("Bu adla bir mağaza zaten var.");
      const shop: Shop = { id: randomUUID(), ...input, createdAt: new Date().toISOString() };
      await mkdir(path.dirname(registryFile()), { recursive: true });
      const tmp = `${registryFile()}.${randomUUID()}.tmp`;
      await writeFile(tmp, JSON.stringify({ shops: [...shops, shop] }, null, 2));
      await rename(tmp, registryFile());
      return shop;
    });
    registryQueue = run.catch(() => undefined);
    return run;
  }
  const sb = await createSupabaseServerClient();
  const created = await sb.rpc("create_shop", { p_name: input.name, p_business_type: input.businessType, p_sku_prefix: input.skuPrefix });
  if (created.error) throw new Error(created.error.message);
  return { id: created.data as string, ...input, createdAt: new Date().toISOString() };
}
