import "server-only";
import { requireUser } from "@/lib/auth/session";
import { backendMode } from "@/lib/config/env";
import { listShops } from "@/lib/data/shops";
import type { Shop } from "@/lib/domain/shops";
import { isPlatformAdmin } from "@/lib/services/applications";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface PlatformShop extends Shop {
  /** Sahiplerin görünen adı / e-postası. */
  owners: string[];
  memberCount: number;
  productCount: number | null;
  clientCount: number | null;
}

/**
 * "Tüm mağazalar" ekranı: platform yöneticisi her kiracı mağazayı görür (RLS: is_platform_admin()).
 * Yönetici değilse null döner; sayfa erişimi reddeder.
 */
export async function listPlatformShops(): Promise<PlatformShop[] | null> {
  const user = await requireUser();
  if (!(await isPlatformAdmin())) return null;
  const shops = await listShops();
  if (backendMode() === "local") {
    return shops.map((s) => ({ ...s, owners: [user.label], memberCount: 1, productCount: null, clientCount: null }));
  }
  const sb = await createSupabaseServerClient();
  const members = await sb.from("workspace_members").select("workspace_id, role, users(display_name)");
  const count = async (table: string, ws: string) => {
    const { count: n, error } = await sb.from(table).select("id", { count: "exact", head: true }).eq("workspace_id", ws);
    return error ? null : (n ?? 0);
  };
  type M = { workspace_id: string; role: string; users: { display_name: string | null } | null };
  const rows = (members.data ?? []) as unknown as M[];
  return Promise.all(
    shops.map(async (s) => {
      const mine = rows.filter((m) => m.workspace_id === s.id);
      const [productCount, clientCount] = await Promise.all([count("products", s.id), count("figure_clients", s.id)]);
      return {
        ...s,
        owners: mine.filter((m) => m.role === "OWNER").map((m) => m.users?.display_name ?? "Adsız hesap"),
        memberCount: mine.length,
        productCount,
        clientCount,
      };
    }),
  );
}
