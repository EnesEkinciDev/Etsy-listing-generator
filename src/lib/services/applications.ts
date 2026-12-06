import "server-only";
import { requireUser } from "@/lib/auth/session";
import { backendMode } from "@/lib/config/env";
import { getRepository } from "@/lib/data";
import { entityToRow, rowToEntity } from "@/lib/data/entities";
import { getActiveShop } from "@/lib/data/shops";
import type { ClientApplication } from "@/lib/domain/client-applications";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Başvurular iki yerde yaşar: üretim müşterisi başvurusu bir mağazaya bağlıdır,
 * Studio OS kullanıcı başvurusu hiçbir mağazaya bağlı değildir (workspace NULL).
 * Mağazaya bağlı depo (getRepository) ikincisini göremediği için Supabase'de
 * doğrudan, RLS ile okunur: mağaza sahibi kendi mağazasınınkini, platform
 * yöneticisi mağazasız başvuruları görür. Yerel modda tek yönetici vardır.
 */
export async function listApplications(limit = 500): Promise<ClientApplication[]> {
  await requireUser();
  if (backendMode() === "local") return (await getRepository()).list("clientApplications", { limit });
  const ws = (await getActiveShop()).id;
  const sb = await createSupabaseServerClient();
  const { data, error } = await sb
    .from("client_applications")
    .select("*")
    .or(`workspace_id.eq.${ws},workspace_id.is.null`)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Veritabanı hatası: ${error.message}`);
  return (data ?? []).map(fromRow);
}

const fromRow = (r: Record<string, unknown>): ClientApplication => ({ ...rowToEntity("clientApplications", r), workspaceId: (r.workspace_id as string | null) ?? null });

export async function getApplication(id: string): Promise<ClientApplication | null> {
  if (backendMode() === "local") return (await getRepository()).get("clientApplications", id);
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const sb = await createSupabaseServerClient();
  const { data, error } = await sb.from("client_applications").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Veritabanı hatası: ${error.message}`);
  return data ? fromRow(data) : null;
}

export async function updateApplication(id: string, patch: Partial<ClientApplication>): Promise<void> {
  if (backendMode() === "local") {
    await (await getRepository()).update("clientApplications", id, patch);
    return;
  }
  const sb = await createSupabaseServerClient();
  const { data, error } = await sb.from("client_applications").update(entityToRow(patch as Record<string, unknown>)).eq("id", id).select("id");
  if (error) throw new Error(`Başvuru güncellenemedi: ${error.message}`);
  if (!data?.length) throw new Error("Başvuru güncellenemedi (yetki yok).");
}

/** Mağaza sahibi veya platform yöneticisi için bekleyen başvuru sayısı (menü rozeti). Migration yoksa 0. */
export async function pendingApplicationCount(): Promise<number> {
  try {
    return (await listApplications(1000)).filter((a) => a.status === "PENDING").length;
  } catch {
    return 0;
  }
}

/** Kullanıcı platform yöneticisi mi (mağazasız davet ve Studio OS başvuruları). Yerel mod: evet. */
export async function isPlatformAdmin(): Promise<boolean> {
  const user = await requireUser();
  if (backendMode() === "local") return true;
  const sb = await createSupabaseServerClient();
  const { data, error } = await sb.from("platform_accounts").select("is_admin").eq("user_id", user.id).maybeSingle();
  if (error) return false;
  return Boolean(data?.is_admin);
}
