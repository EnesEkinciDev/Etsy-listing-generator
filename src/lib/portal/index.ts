import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { cache } from "react";
import { requireUser, type SessionUser } from "@/lib/auth/session";
import { backendMode } from "@/lib/config/env";
import { entityToRow, rowToEntity } from "@/lib/data/entities";
import type { ClientEarning, ClientOrder, FigureClient, NewClientOrder } from "@/lib/domain/client-orders";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Müşteri portalı veri katmanı. Müşteri kullanıcıları workspace üyesi olmadığından
 * getRepository() kullanılmaz; erişim tamamen RLS ile kendi müşteri kaydına sınırlıdır
 * (client_users). Tüm sorgular ayrıca client_id ile filtrelenir.
 */
export const PORTAL_CLIENT_COOKIE = "vf_client";

export interface PortalContext {
  user: SessionUser;
  client: FigureClient;
  workspaceId: string;
  /** Kullanıcının bağlı olduğu tüm müşteriler (birden fazlaysa seçici gösterilir). */
  clients: FigureClient[];
  sb: SupabaseClient;
}

export type PortalState = { kind: "local" } | { kind: "none"; user: SessionUser } | ({ kind: "ok" } & PortalContext);

export const getPortal = cache(async (): Promise<PortalState> => {
  const user = await requireUser();
  if (backendMode() !== "supabase") return { kind: "local" };
  const sb = await createSupabaseServerClient();
  const links = await sb.from("client_users").select("client_id, workspace_id").eq("user_id", user.id);
  if (links.error || !links.data?.length) return { kind: "none", user };
  const ids = links.data.map((l) => l.client_id as string);
  const res = await sb.from("figure_clients").select("*").in("id", ids).order("name");
  if (res.error || !res.data?.length) return { kind: "none", user };
  const clients = res.data.map((r) => rowToEntity("figureClients", r));
  const wanted = (await cookies()).get(PORTAL_CLIENT_COOKIE)?.value;
  const client = clients.find((c) => c.id === wanted) ?? clients[0];
  const workspaceId = links.data.find((l) => l.client_id === client.id)!.workspace_id as string;
  return { kind: "ok", user, client, clients, workspaceId, sb };
});

export async function requirePortal(): Promise<PortalContext> {
  const p = await getPortal();
  if (p.kind !== "ok") throw new Error("Bu hesap bir müşteri kaydına bağlı değil.");
  return p;
}

export async function listPortalOrders(ctx: PortalContext): Promise<ClientOrder[]> {
  const { data, error } = await ctx.sb
    .from("client_orders")
    .select("*")
    .eq("client_id", ctx.client.id)
    .order("sale_date", { ascending: false, nullsFirst: false })
    .limit(2000);
  if (error) throw new Error(`Veritabanı hatası: ${error.message}`);
  return (data ?? []).map((r) => rowToEntity("clientOrders", r));
}

export async function listPortalEarnings(ctx: PortalContext): Promise<ClientEarning[]> {
  const { data, error } = await ctx.sb.from("client_earnings").select("*").eq("client_id", ctx.client.id).order("period_month", { ascending: false });
  if (error) throw new Error(`Veritabanı hatası: ${error.message}`);
  return (data ?? []).map((r) => rowToEntity("clientEarnings", r));
}

/** Var olan satırları (dedupe_key) atlayarak ekler. */
export async function insertPortalOrders(ctx: PortalContext, rows: NewClientOrder[]): Promise<{ inserted: number; skipped: number }> {
  if (rows.length === 0) return { inserted: 0, skipped: 0 };
  const payload = rows.map((r) => ({ ...entityToRow(r as unknown as Record<string, unknown>), workspace_id: ctx.workspaceId, client_id: ctx.client.id }));
  const { data, error } = await ctx.sb.from("client_orders").upsert(payload, { onConflict: "client_id,dedupe_key", ignoreDuplicates: true }).select("id");
  if (error) throw new Error(`Siparişler kaydedilemedi: ${error.message}`);
  const inserted = data?.length ?? 0;
  return { inserted, skipped: rows.length - inserted };
}

export async function upsertPortalEarning(
  ctx: PortalContext,
  e: Pick<ClientEarning, "periodMonth" | "grossSales" | "etsyFees" | "adSpend" | "netEarnings" | "currency" | "clientNote">,
) {
  const row = { ...entityToRow(e as unknown as Record<string, unknown>), workspace_id: ctx.workspaceId, client_id: ctx.client.id };
  const { error } = await ctx.sb.from("client_earnings").upsert(row, { onConflict: "client_id,period_month" });
  if (error) throw new Error(`Kazanç kaydedilemedi: ${error.message}`);
}

/** Portal işlemlerinin denetim kaydı (activity_logs, entity_type = client_portal). */
export async function portalAudit(ctx: PortalContext, action: string, details: Record<string, unknown> = {}) {
  const { error } = await ctx.sb.from("activity_logs").insert({
    workspace_id: ctx.workspaceId,
    actor_id: ctx.user.id,
    actor_label: `${ctx.user.label} (müşteri: ${ctx.client.name})`,
    action,
    entity_type: "client_portal",
    entity_id: ctx.client.id,
    details,
  });
  if (error) throw new Error(`Denetim kaydı yazılamadı: ${error.message}`);
}
