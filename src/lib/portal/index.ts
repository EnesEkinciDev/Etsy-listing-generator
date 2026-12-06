import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { cache } from "react";
import { requireUser, type SessionUser } from "@/lib/auth/session";
import { backendMode } from "@/lib/config/env";
import { entityToRow, rowToEntity } from "@/lib/data/entities";
import type { ClientEarning, ClientOrder, FigureClient, NewClientOrder } from "@/lib/domain/client-orders";
import type { ClientPriceRule } from "@/lib/domain/client-pricing";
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

/** Müşterinin görebildiği etkin fiyat kuralları (kendisine özel + varsayılan). */
export async function listPortalPriceRules(ctx: PortalContext): Promise<ClientPriceRule[]> {
  const { data, error } = await ctx.sb
    .from("client_price_rules")
    .select("*")
    .eq("workspace_id", ctx.workspaceId)
    .eq("active", true)
    .or(`client_id.is.null,client_id.eq.${ctx.client.id}`);
  if (error) return []; // fiyat migration'ı henüz yoksa liste boş
  return (data ?? []).map((r) => rowToEntity("clientPriceRules", r));
}

export interface PortalSize {
  id: string;
  label: string;
  heightIn: number | null;
  widthIn: number;
  active: boolean;
}

/** Mağazanın etkin 3D figür boyları (sipariş formu). Maliyetler müşteriye gösterilmez (RLS). */
export async function listPortalSizes(ctx: PortalContext): Promise<PortalSize[]> {
  const { data, error } = await ctx.sb
    .from("product_sizes")
    .select("id, label, width_in, height_in, active")
    .eq("workspace_id", ctx.workspaceId)
    .eq("kind", "FIGURE_HEIGHT")
    .eq("active", true)
    .order("width_in");
  if (error) return []; // boyut migration'ı henüz yoksa liste boş
  return (data ?? []).map((r) => ({
    id: r.id as string,
    label: r.label as string,
    widthIn: Number(r.width_in),
    heightIn: r.height_in === null ? null : Number(r.height_in),
    active: r.active as boolean,
  }));
}

/**
 * Var olan satırları (dedupe_key) atlayarak ekler. Tutarlar veritabanında
 * fiyat listesinden hesaplanır (müşteri gönderdiği değerle değiştiremez).
 */
export async function insertPortalOrders(
  ctx: PortalContext,
  rows: NewClientOrder[],
): Promise<{ inserted: number; skipped: number; due: number | null; unpriced: number }> {
  if (rows.length === 0) return { inserted: 0, skipped: 0, due: null, unpriced: 0 };
  const payload = rows.map((r) => ({ ...entityToRow(r as unknown as Record<string, unknown>), workspace_id: ctx.workspaceId, client_id: ctx.client.id }));
  const { data, error } = await ctx.sb.from("client_orders").upsert(payload, { onConflict: "client_id,dedupe_key", ignoreDuplicates: true }).select("id, amount_due");
  if (error) throw new Error(`Siparişler kaydedilemedi: ${error.message}`);
  const inserted = data?.length ?? 0;
  let due: number | null = null;
  let unpriced = 0;
  for (const r of data ?? []) {
    if (r.amount_due === null) unpriced++;
    else due = Math.round(((due ?? 0) + Number(r.amount_due)) * 100) / 100;
  }
  return { inserted, skipped: rows.length - inserted, due, unpriced };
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
