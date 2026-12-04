import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Şifreli entegrasyon anahtarı deposu. Yalnızca şifreli metin ve ekranda
 * gösterilecek maske (hint) saklanır; düz metin hiçbir zaman diske/DB'ye yazılmaz.
 */
export interface SecretRecord {
  name: string;
  ciphertext: string;
  /** Maskelenmiş gösterim (ör. "••••abcd"); düz metin değildir. */
  hint: string;
  updatedAt: string;
  updatedBy: string;
}

export interface SecretStore {
  list(): Promise<SecretRecord[]>;
  set(record: SecretRecord): Promise<void>;
  remove(name: string): Promise<void>;
}

/** Yerel mod: DATA_DIR/secrets.json, yalnızca sahibin okuyabildiği (0600) dosya. */
export class LocalSecretStore implements SecretStore {
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private readonly file: string) {}

  async list(): Promise<SecretRecord[]> {
    try {
      const data = JSON.parse(await readFile(this.file, "utf8")) as { secrets?: SecretRecord[] };
      return data.secrets ?? [];
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw e;
    }
  }

  private mutate(fn: (rows: SecretRecord[]) => SecretRecord[]) {
    const run = this.queue.then(async () => {
      const rows = fn(await this.list());
      await mkdir(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.${randomUUID()}.tmp`;
      await writeFile(tmp, JSON.stringify({ secrets: rows }, null, 2), { mode: 0o600 });
      await rename(tmp, this.file);
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  set(record: SecretRecord) {
    return this.mutate((rows) => [...rows.filter((r) => r.name !== record.name), record]);
  }

  remove(name: string) {
    return this.mutate((rows) => rows.filter((r) => r.name !== name));
  }
}

/**
 * Supabase modu: `integration_secrets` tablosu. Tabloda RLS açık ve hiçbir
 * politika yok; anon/authenticated rolleri okuyamaz. Yalnızca sunucudaki
 * service_role istemcisi erişir (sahiplik kontrolü çağıran tarafta yapılır).
 */
export class SupabaseSecretStore implements SecretStore {
  constructor(
    private readonly sb: SupabaseClient,
    private readonly workspaceId: string,
  ) {}

  async list(): Promise<SecretRecord[]> {
    const { data, error } = await this.sb
      .from("integration_secrets")
      .select("name, ciphertext, hint, updated_at, updated_by")
      .eq("workspace_id", this.workspaceId);
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => ({
      name: r.name as string,
      ciphertext: r.ciphertext as string,
      hint: r.hint as string,
      updatedAt: r.updated_at as string,
      updatedBy: (r.updated_by as string | null) ?? "",
    }));
  }

  async set(r: SecretRecord) {
    const { error } = await this.sb.from("integration_secrets").upsert(
      { workspace_id: this.workspaceId, name: r.name, ciphertext: r.ciphertext, hint: r.hint, updated_at: r.updatedAt, updated_by: r.updatedBy },
      { onConflict: "workspace_id,name" },
    );
    if (error) throw new Error(error.message);
  }

  async remove(name: string) {
    const { error } = await this.sb.from("integration_secrets").delete().eq("workspace_id", this.workspaceId).eq("name", name);
    if (error) throw new Error(error.message);
  }
}
