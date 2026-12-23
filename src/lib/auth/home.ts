import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MAIN_PANEL_PATH } from "@/lib/domain/panels";
import { backendMode } from "@/lib/config/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Girişten sonra açılacak adres. Ana panel yetkisi olan e-posta /ana-panel'e gider;
 * diğer herkes "/" adresine: proxy.ts ve listShops() oradan mağaza paneline, müşteri
 * portalına ya da mağaza kurulumuna ayırır. Yalnızca yönlendirmedir, yetki vermez.
 * Yerel modda tek yönetici vardır.
 */
export async function homePath(client?: SupabaseClient): Promise<string> {
  if (backendMode() === "local") return MAIN_PANEL_PATH;
  const sb = client ?? (await createSupabaseServerClient());
  const { data } = await sb.auth.getUser();
  if (!data.user) return "/login";
  const { data: row, error } = await sb.from("platform_accounts").select("is_admin").eq("user_id", data.user.id).maybeSingle();
  return !error && row?.is_admin ? MAIN_PANEL_PATH : "/";
}
