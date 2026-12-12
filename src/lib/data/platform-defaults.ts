import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { cache } from "react";
import { requireUser } from "@/lib/auth/session";
import { backendMode, env } from "@/lib/config/env";
import type { PlatformDefault, PlatformDefaultKey, PlatformScope } from "@/lib/domain/platform-defaults";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Platform varsayılanlarının deposu. Supabase: platform_defaults tablosu (okuma herkese,
 * yazma yalnızca platform yöneticisine — RLS). Yerel mod: DATA_DIR/platform-defaults.json.
 * Tablo yoksa (migration uygulanmadı) okuma boş döner; miras sessizce sistem varsayılanına düşer.
 */

const file = () => path.resolve(env().DATA_DIR, "platform-defaults.json");
let queue: Promise<unknown> = Promise.resolve();

async function readLocal(): Promise<PlatformDefault[]> {
  try {
    return (JSON.parse(await readFile(file(), "utf8")) as { defaults?: PlatformDefault[] }).defaults ?? [];
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
}

async function writeLocal(mutate: (all: PlatformDefault[]) => PlatformDefault[]) {
  const run = queue.then(async () => {
    const next = mutate(await readLocal());
    await mkdir(path.dirname(file()), { recursive: true });
    const tmp = `${file()}.${randomUUID()}.tmp`;
    await writeFile(tmp, JSON.stringify({ defaults: next }, null, 2));
    await rename(tmp, file());
  });
  queue = run.catch(() => undefined);
  await run;
}

/** İstek başına tüm platform varsayılanları. */
export const listPlatformDefaults = cache(async (): Promise<PlatformDefault[]> => {
  await requireUser();
  if (backendMode() === "local") return readLocal();
  const sb = await createSupabaseServerClient();
  const { data, error } = await sb.from("platform_defaults").select("key, scope, value, updated_by, updated_at");
  if (error) return [];
  return (data ?? []).map((r) => ({
    key: r.key as PlatformDefaultKey,
    scope: r.scope as PlatformScope,
    value: r.value as Record<string, unknown>,
    updatedBy: (r.updated_by as string | null) ?? null,
    updatedAt: r.updated_at as string,
  }));
});

export async function getPlatformDefault<T = Record<string, unknown>>(key: PlatformDefaultKey, scope: PlatformScope): Promise<PlatformDefault<T> | null> {
  const found = (await listPlatformDefaults()).find((d) => d.key === key && d.scope === scope);
  return (found as PlatformDefault<T> | undefined) ?? null;
}

/** Yalnızca platform yöneticisi (çağıran kontrol eder; Supabase'de RLS de engeller). */
export async function setPlatformDefault(key: PlatformDefaultKey, scope: PlatformScope, value: Record<string, unknown>): Promise<void> {
  const user = await requireUser();
  if (backendMode() === "local") {
    const row: PlatformDefault = { key, scope, value, updatedBy: user.label, updatedAt: new Date().toISOString() };
    await writeLocal((all) => [...all.filter((d) => !(d.key === key && d.scope === scope)), row]);
    return;
  }
  const sb = await createSupabaseServerClient();
  const { error } = await sb.from("platform_defaults").upsert({ key, scope, value, updated_by: user.label }, { onConflict: "key,scope" });
  if (error) throw new Error(/platform_defaults|schema cache/.test(error.message) ? "Veritabanı güncellemesi henüz uygulanmamış." : error.message);
}

export async function clearPlatformDefault(key: PlatformDefaultKey, scope: PlatformScope): Promise<void> {
  await requireUser();
  if (backendMode() === "local") {
    await writeLocal((all) => all.filter((d) => !(d.key === key && d.scope === scope)));
    return;
  }
  const sb = await createSupabaseServerClient();
  const { error } = await sb.from("platform_defaults").delete().eq("key", key).eq("scope", scope);
  if (error) throw new Error(error.message);
}
