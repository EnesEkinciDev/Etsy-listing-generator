import "server-only";
import { requireUser } from "@/lib/auth/session";
import { backendMode } from "@/lib/config/env";
import { getRepositoryForShop } from "@/lib/data";
import { listShops } from "@/lib/data/shops";
import { canReceiveMainAccess, panelFor, type Panel } from "@/lib/domain/panels";
import type { Role } from "@/lib/domain/access";
import { figureFirst, type Shop } from "@/lib/domain/shops";
import { isPlatformAdmin } from "@/lib/services/applications";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface PlatformShop extends Shop {
  /** Sahiplerin görünen adı / e-postası. */
  owners: string[];
  memberCount: number;
  productCount: number | null;
  clientCount: number | null;
  /** Alınan + üretimdeki müşteri siparişleri. */
  openOrderCount: number | null;
}

const OPEN_ORDER_STATUSES = ["RECEIVED", "IN_PRODUCTION"] as const;

/**
 * "Tüm mağazalar" ekranı: platform yöneticisi her kiracı mağazayı görür (RLS: is_platform_admin()).
 * Yönetici değilse null döner; sayfa erişimi reddeder.
 */
export async function listPlatformShops(): Promise<PlatformShop[] | null> {
  const user = await requireUser();
  if (!(await isPlatformAdmin())) return null;
  const shops = figureFirst(await listShops());
  if (backendMode() === "local") {
    return Promise.all(
      shops.map(async (s) => {
        const repo = await getRepositoryForShop(s.id);
        const [products, clients, orders] = repo ? await Promise.all([repo.listProducts(), repo.list("figureClients"), repo.list("clientOrders")]) : [null, null, null];
        return {
          ...s,
          owners: [user.label],
          memberCount: 1,
          productCount: products?.length ?? null,
          clientCount: clients?.length ?? null,
          openOrderCount: orders?.filter((o) => (OPEN_ORDER_STATUSES as readonly string[]).includes(o.status)).length ?? null,
        };
      }),
    );
  }
  const sb = await createSupabaseServerClient();
  const members = await sb.from("workspace_members").select("workspace_id, role, users(display_name)");
  const count = async (table: string, ws: string) => {
    const { count: n, error } = await sb.from(table).select("id", { count: "exact", head: true }).eq("workspace_id", ws);
    return error ? null : (n ?? 0);
  };
  const openOrders = async (ws: string) => {
    const { count: n, error } = await sb
      .from("client_orders")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", ws)
      .in("status", [...OPEN_ORDER_STATUSES]);
    return error ? null : (n ?? 0);
  };
  type M = { workspace_id: string; role: string; users: { display_name: string | null } | null };
  const rows = (members.data ?? []) as unknown as M[];
  return Promise.all(
    shops.map(async (s) => {
      const mine = rows.filter((m) => m.workspace_id === s.id);
      const [productCount, clientCount, openOrderCount] = await Promise.all([count("products", s.id), count("figure_clients", s.id), openOrders(s.id)]);
      return {
        ...s,
        owners: mine.filter((m) => m.role === "OWNER").map((m) => m.users?.display_name ?? "Adsız hesap"),
        memberCount: mine.length,
        productCount,
        clientCount,
        openOrderCount,
      };
    }),
  );
}

export interface PlatformAccount {
  userId: string;
  email: string;
  panel: Panel;
  isMe: boolean;
  shops: { name: string; role: Role }[];
  clients: string[];
  /** Mağazasız davet kaydı var (kendi mağazasını kurabilir). */
  canCreateShop: boolean;
  canReceiveMain: boolean;
}

/**
 * Sistemdeki bütün hesaplar ve girişte açılan panel. Üç kaynağı birleştirir: platform hesapları,
 * mağaza üyelikleri, müşteri portalı kullanıcıları. Ana panel yetkisi yoksa null.
 */
export async function listPlatformAccounts(): Promise<PlatformAccount[] | null> {
  const me = await requireUser();
  if (!(await isPlatformAdmin())) return null;
  if (backendMode() === "local") {
    const shops = (await listShops()).map((s) => ({ name: s.name, role: "OWNER" as const }));
    return [{ userId: me.id, email: me.label, panel: "MAIN", isMe: true, shops, clients: [], canCreateShop: true, canReceiveMain: true }];
  }
  const sb = await createSupabaseServerClient();
  const [accounts, members, clients] = await Promise.all([
    sb.from("platform_accounts").select("user_id, email, is_admin"),
    sb.from("workspace_members").select("user_id, role, users(display_name), workspaces(name)"),
    sb.from("client_users").select("user_id, email, figure_clients(name)"),
  ]);
  for (const r of [accounts, members, clients]) if (r.error) throw new Error(`Veritabanı hatası: ${r.error.message}`);

  type Acc = { email: string | null; mainAccess: boolean; canCreateShop: boolean; shops: PlatformAccount["shops"]; clients: string[] };
  const byUser = new Map<string, Acc>();
  const at = (id: string) => {
    let a = byUser.get(id);
    if (!a) byUser.set(id, (a = { email: null, mainAccess: false, canCreateShop: false, shops: [], clients: [] }));
    return a;
  };
  for (const r of accounts.data ?? []) {
    const a = at(r.user_id as string);
    a.email = r.email as string | null;
    a.mainAccess = Boolean(r.is_admin);
    a.canCreateShop = true;
  }
  type M = { user_id: string; role: Role; users: { display_name: string | null } | null; workspaces: { name: string } | null };
  for (const r of (members.data ?? []) as unknown as M[]) {
    const a = at(r.user_id);
    a.email ??= r.users?.display_name ?? null;
    a.shops.push({ name: r.workspaces?.name ?? "Mağaza", role: r.role });
  }
  type C = { user_id: string; email: string | null; figure_clients: { name: string } | null };
  for (const r of (clients.data ?? []) as unknown as C[]) {
    const a = at(r.user_id);
    a.email ??= r.email;
    a.clients.push(r.figure_clients?.name ?? "Müşteri");
  }
  const order: Panel[] = ["MAIN", "SHOP", "SETUP", "PORTAL", "NONE"];
  return [...byUser]
    .map(([userId, a]) => {
      const counts = { shopCount: a.shops.length, portalClientCount: a.clients.length, canCreateShop: a.canCreateShop };
      return {
        userId,
        email: a.email ?? userId,
        panel: panelFor({ mainAccess: a.mainAccess, ...counts }),
        isMe: userId === me.id,
        shops: a.shops,
        clients: a.clients,
        canCreateShop: a.canCreateShop,
        canReceiveMain: canReceiveMainAccess(counts),
      };
    })
    .sort((x, y) => order.indexOf(x.panel) - order.indexOf(y.panel) || x.email.localeCompare(y.email, "tr"));
}
