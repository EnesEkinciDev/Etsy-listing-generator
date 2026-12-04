import "server-only";
import path from "node:path";
import { cache } from "react";
import { requireUser } from "@/lib/auth/session";
import { backendMode, env, type ServerEnv } from "@/lib/config/env";
import { getRepository } from "@/lib/data";
import { SupabaseRepository } from "@/lib/data/supabase-repository";
import { decryptSecret, deriveKey, encryptSecret } from "@/lib/secrets/crypto";
import { LocalSecretStore, SupabaseSecretStore, type SecretStore } from "@/lib/secrets/store";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@/lib/supabase/server";
import { INTEGRATIONS, getDefinition, getField, maskValue, type FieldKind, type IntegrationKey } from "./catalog";

/**
 * Entegrasyon anahtarlarının çözümlenmesi.
 * Öncelik: panelden girilen (şifreli saklanan) değer → sunucu ortam değişkeni → yok.
 * Düz metin değerler yalnızca bu modülde, sunucuda çözülür; arayüze sadece maske gider.
 */

export type ValueSource = "panel" | "env";

export interface FieldStatus {
  name: string;
  label: string;
  kind: FieldKind;
  hint?: string;
  source: ValueSource | null;
  /** Maskeli gösterim; gizli olmayan alanlarda değerin kendisi. */
  display: string | null;
  updatedAt: string | null;
  /** Panelde kayıt var ama mevcut şifreleme anahtarıyla çözülemiyor. */
  undecryptable: boolean;
}

export interface IntegrationStatus {
  key: IntegrationKey;
  name: string;
  purpose: string;
  phase: number;
  note?: string;
  fields: FieldStatus[];
  configured: boolean;
  missing: string[];
  /** Canlı erişim doğrulanmadı; bağlantı testleri ilgili fazlarda eklenecek. */
  liveVerified: false;
}

export interface SecretContext {
  store: SecretStore | null;
  key: Buffer | null;
  canManage: boolean;
  /** Panelden kaydetme neden kapalı (varsa). */
  disabledReason: string | null;
}

let localStore: LocalSecretStore | null = null;

export const getSecretContext = cache(async (): Promise<SecretContext> => {
  await requireUser();
  const e = env();
  const material = e.SECRETS_ENCRYPTION_KEY ?? e.AUTH_SECRET;
  const key = material ? deriveKey(material) : null;
  const noKey = "Panelden anahtar kaydetmek için sunucuda SECRETS_ENCRYPTION_KEY (en az 32 karakter) tanımlanmalı.";

  if (backendMode() === "local") {
    localStore ??= new LocalSecretStore(path.resolve(e.DATA_DIR, "secrets.json"));
    return { store: localStore, key, canManage: true, disabledReason: key ? null : noKey };
  }

  const repo = await getRepository();
  if (!(repo instanceof SupabaseRepository)) throw new Error("Beklenmeyen depo türü.");
  const sb = await createSupabaseServerClient();
  const owner = await sb.rpc("is_workspace_owner", { ws: repo.workspaceId });
  const canManage = owner.data === true;
  if (!e.SUPABASE_SERVICE_ROLE_KEY) {
    return { store: null, key, canManage, disabledReason: "Supabase modunda panelden anahtar saklamak için sunucuda SUPABASE_SERVICE_ROLE_KEY tanımlanmalı." };
  }
  const store = new SupabaseSecretStore(createSupabaseServiceClient(), repo.workspaceId);
  const reason = !key ? noKey : !canManage ? "Anahtarları yalnızca workspace sahibi yönetebilir." : null;
  return { store, key, canManage, disabledReason: reason };
});

interface Resolved {
  value: string | null;
  source: ValueSource | null;
  updatedAt: string | null;
  undecryptable: boolean;
}

const resolveAll = cache(async (): Promise<Map<string, Resolved>> => {
  const ctx = await getSecretContext();
  const records = ctx.store ? await ctx.store.list() : [];
  const e = env();
  const out = new Map<string, Resolved>();
  for (const def of INTEGRATIONS) {
    for (const f of def.fields) {
      const rec = records.find((r) => r.name === f.name);
      const panel = rec && ctx.key ? decryptSecret(rec.ciphertext, ctx.key, f.name) : null;
      const envValue = (e[f.name as keyof ServerEnv] as string | undefined) ?? null;
      if (panel) out.set(f.name, { value: panel, source: "panel", updatedAt: rec!.updatedAt, undecryptable: false });
      else if (envValue) out.set(f.name, { value: envValue, source: "env", updatedAt: null, undecryptable: Boolean(rec) });
      else out.set(f.name, { value: null, source: null, updatedAt: rec?.updatedAt ?? null, undecryptable: Boolean(rec) });
    }
  }
  return out;
});

/** Sunucu tarafı kodun bir anahtara erişmesi için tek giriş noktası. Yoksa null. */
export async function getIntegrationValue(name: string): Promise<string | null> {
  if (!getField(name)) throw new Error(`Bilinmeyen entegrasyon alanı: ${name}`);
  return (await resolveAll()).get(name)?.value ?? null;
}

export async function getIntegrationStatuses(): Promise<IntegrationStatus[]> {
  const all = await resolveAll();
  return INTEGRATIONS.map((d) => {
    const fields: FieldStatus[] = d.fields.map((f) => {
      const r = all.get(f.name)!;
      return {
        name: f.name,
        label: f.label,
        kind: f.kind,
        hint: f.hint,
        source: r.source,
        display: r.value ? maskValue(f, r.value) : null,
        updatedAt: r.updatedAt,
        undecryptable: r.undecryptable,
      };
    });
    const missing = fields.filter((f) => !f.source).map((f) => f.name);
    return { key: d.key, name: d.name, purpose: d.purpose, phase: d.phase, note: d.note, fields, configured: missing.length === 0, missing, liveVerified: false };
  });
}

export type IntegrationCheck =
  | { ok: true; values: Record<string, string> }
  | { ok: false; missing: string[]; message: string };

/**
 * Bir özelliğin ihtiyaç duyduğu entegrasyonu kontrol eder. Anahtar yoksa
 * HATA FIRLATMAZ; arayüzde gösterilecek "anahtar girilmedi" mesajı döner.
 */
export async function requireIntegration(key: IntegrationKey): Promise<IntegrationCheck> {
  const d = getDefinition(key);
  const all = await resolveAll();
  const values: Record<string, string> = {};
  const missing: string[] = [];
  for (const f of d.fields) {
    const v = all.get(f.name)?.value;
    if (v) values[f.name] = v;
    else missing.push(f.label);
  }
  if (missing.length) return { ok: false, missing, message: `${d.name} anahtarı girilmedi (${missing.join(", ")}). Ayarlar → Entegrasyonlar'dan ekleyebilirsiniz.` };
  return { ok: true, values };
}

/** Panelden girilen değeri şifreleyip saklar. Çağıran taraf doğrulama ve yetkiyi kontrol eder. */
export async function storeIntegrationValue(name: string, value: string, actor: string) {
  const f = getField(name);
  if (!f) throw new Error(`Bilinmeyen entegrasyon alanı: ${name}`);
  const ctx = await getSecretContext();
  if (!ctx.store || !ctx.key || !ctx.canManage) throw new Error(ctx.disabledReason ?? "Anahtar kaydetme kapalı.");
  await ctx.store.set({ name, ciphertext: encryptSecret(value, ctx.key, name), hint: maskValue(f, value), updatedAt: new Date().toISOString(), updatedBy: actor });
}

export async function removeIntegrationValue(name: string) {
  if (!getField(name)) throw new Error(`Bilinmeyen entegrasyon alanı: ${name}`);
  const ctx = await getSecretContext();
  if (!ctx.store || !ctx.canManage) throw new Error(ctx.disabledReason ?? "Anahtar silme kapalı.");
  await ctx.store.remove(name);
}
