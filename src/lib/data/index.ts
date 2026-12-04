import "server-only";
import { cache } from "react";
import { requireUser } from "@/lib/auth/session";
import { backendMode, env } from "@/lib/config/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { LocalRepository } from "./local-repository";
import type { Repository } from "./repository";
import { SupabaseRepository } from "./supabase-repository";
import { LocalStorage, SupabaseStorage, type StorageAdapter } from "@/lib/storage";
import path from "node:path";

let local: LocalRepository | null = null;

/**
 * İstek başına depo. Oturum zorunludur (requireUser); oturum yoksa /login'e
 * yönlendirir. Supabase modunda kullanıcının workspace'i çözülür.
 */
export const getRepository = cache(async (): Promise<Repository> => {
  const user = await requireUser();
  if (backendMode() === "local") {
    local ??= new LocalRepository(env().DATA_DIR);
    return local;
  }
  const sb = await createSupabaseServerClient();
  let ws = env().SUPABASE_WORKSPACE_ID;
  if (!ws) {
    const { data, error } = await sb.from("workspace_members").select("workspace_id").eq("user_id", user.id).limit(1).maybeSingle();
    if (error) throw new Error(error.message);
    ws = (data?.workspace_id as string | undefined) ?? undefined;
    if (!ws) {
      const created = await sb.rpc("create_workspace", { p_name: "Vesper Fern Art Co." });
      if (created.error) throw new Error(created.error.message);
      ws = created.data as string;
    }
  }
  const repo = new SupabaseRepository(sb, ws, user.id);
  await repo.ensureDefaults();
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
