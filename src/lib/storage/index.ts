import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Dosya depolama. Kural: yüklenen dosyalar ASLA overwrite edilmez.
 *  - Yerel: `wx` bayrağı (dosya varsa hata).
 *  - Supabase Storage: `upsert: false` + RLS'te update/delete politikası yok.
 */
export interface StoredObject {
  storagePath: string;
  sha256: string;
  bytes: number;
}

export interface StorageAdapter {
  put(prefix: string, fileName: string, data: Buffer, mimeType: string): Promise<StoredObject>;
  get(storagePath: string): Promise<Buffer>;
}

export const sha256 = (data: Buffer) => createHash("sha256").update(data).digest("hex");

export function safeFileName(name: string) {
  const base = path.basename(name).normalize("NFKD").replace(/[^\w.\-]+/g, "_").replace(/_+/g, "_");
  return base.slice(-120) || "file";
}

export class LocalStorage implements StorageAdapter {
  constructor(private root: string) {}

  private resolve(storagePath: string) {
    const full = path.resolve(this.root, storagePath);
    if (!full.startsWith(path.resolve(this.root) + path.sep)) throw new Error("Geçersiz depolama yolu.");
    return full;
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- arayüz uyumu; yerel diskte MIME gerekmez
  async put(prefix: string, fileName: string, data: Buffer, _mimeType?: string): Promise<StoredObject> {
    const storagePath = path.posix.join(prefix, `${randomUUID()}_${safeFileName(fileName)}`);
    const full = this.resolve(storagePath);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, data, { flag: "wx" });
    return { storagePath, sha256: sha256(data), bytes: data.length };
  }

  async get(storagePath: string) {
    return readFile(this.resolve(storagePath));
  }
}

export class SupabaseStorage implements StorageAdapter {
  constructor(
    private sb: SupabaseClient,
    private workspaceId: string,
    private bucket = "artwork",
  ) {}

  async put(prefix: string, fileName: string, data: Buffer, mimeType: string): Promise<StoredObject> {
    const storagePath = path.posix.join(this.workspaceId, prefix, `${randomUUID()}_${safeFileName(fileName)}`);
    const { error } = await this.sb.storage.from(this.bucket).upload(storagePath, data, { contentType: mimeType, upsert: false });
    if (error) throw new Error(`Depolama hatası: ${error.message}`);
    return { storagePath, sha256: sha256(data), bytes: data.length };
  }

  async get(storagePath: string) {
    const { data, error } = await this.sb.storage.from(this.bucket).download(storagePath);
    if (error || !data) throw new Error(`Depolama hatası: ${error?.message ?? "dosya yok"}`);
    return Buffer.from(await data.arrayBuffer());
  }
}
