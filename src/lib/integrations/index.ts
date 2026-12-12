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
import { DEFAULT_LOCAL_SHOP_ID, getActiveShop, getPrimaryShop } from "@/lib/data/shops";
import { INTEGRATIONS, fieldScope, getDefinition, getField, maskValue, type FieldKind, type FieldScope, type IntegrationField, type IntegrationKey } from "./catalog";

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
  scope: FieldScope;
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
  /** Etkin mağazaya özel alanların deposu. */
  shopStore: SecretStore | null;
  /** Tüm mağazalarda ortak alanların deposu (en eski mağazada tutulur). */
  accountStore: SecretStore | null;
  key: Buffer | null;
  canManage: boolean;
  canManageAccount: boolean;
  /** Panelden kaydetme neden kapalı (varsa). */
  disabledReason: string | null;
  /** Ortak alanlar neden yönetilemiyor (varsa). */
  accountDisabledReason: string | null;
  shopName: string;
  accountShopName: string;
}

const localStores = new Map<string, LocalSecretStore>();
function localStore(file: string) {
  let s = localStores.get(file);
  if (!s) localStores.set(file, (s = new LocalSecretStore(file)));
  return s;
}

export const getSecretContext = cache(async (): Promise<SecretContext> => {
  await requireUser();
  const e = env();
  const material = e.SECRETS_ENCRYPTION_KEY ?? e.AUTH_SECRET;
  const key = material ? deriveKey(material) : null;
  const noKey = "Panelden anahtar kaydetmek için sunucuda SECRETS_ENCRYPTION_KEY (en az 32 karakter) tanımlanmalı.";
  const [shop, ownPrimary] = await Promise.all([getActiveShop(), getPrimaryShop()]);
  // Platform yöneticisi müşteri mağazasındayken o mağazanın anahtarlarını görür (kendi ortak anahtarlarını değil).
  const primary = shop.own === false ? shop : ownPrimary;
  const names = { shopName: shop.name, accountShopName: primary.name };

  if (backendMode() === "local") {
    // Varsayılan mağaza ve ortak alanlar secrets.json'da; diğer mağazalar kendi dosyasında.
    const accountStore = localStore(path.resolve(e.DATA_DIR, "secrets.json"));
    const shopStore = shop.id === DEFAULT_LOCAL_SHOP_ID ? accountStore : localStore(path.resolve(e.DATA_DIR, `secrets.${shop.id}.json`));
    const reason = key ? null : noKey;
    return { shopStore, accountStore, key, canManage: true, canManageAccount: true, disabledReason: reason, accountDisabledReason: reason, ...names };
  }

  const repo = await getRepository();
  if (!(repo instanceof SupabaseRepository)) throw new Error("Beklenmeyen depo türü.");
  const sb = await createSupabaseServerClient();
  const [owner, primaryOwner] = await Promise.all([
    sb.rpc("is_workspace_owner", { ws: repo.workspaceId }),
    primary.id === repo.workspaceId ? Promise.resolve(null) : sb.rpc("is_workspace_owner", { ws: primary.id }),
  ]);
  const canManage = owner.data === true;
  const canManageAccount = primaryOwner === null ? canManage : primaryOwner.data === true;
  if (!e.SUPABASE_SERVICE_ROLE_KEY) {
    const r = "Supabase modunda panelden anahtar saklamak için sunucuda SUPABASE_SERVICE_ROLE_KEY tanımlanmalı.";
    return { shopStore: null, accountStore: null, key, canManage, canManageAccount, disabledReason: r, accountDisabledReason: r, ...names };
  }
  const service = createSupabaseServiceClient();
  const shopStore = new SupabaseSecretStore(service, repo.workspaceId);
  const accountStore = primary.id === repo.workspaceId ? shopStore : new SupabaseSecretStore(service, primary.id);
  const reason = !key ? noKey : !canManage ? "Anahtarları yalnızca mağaza sahibi yönetebilir." : null;
  const accountReason = !key ? noKey : !canManageAccount ? `Ortak anahtarları yalnızca “${primary.name}” sahibi yönetebilir.` : null;
  return { shopStore, accountStore, key, canManage, canManageAccount, disabledReason: reason, accountDisabledReason: accountReason, ...names };
});

const storeFor = (ctx: SecretContext, f: IntegrationField) =>
  fieldScope(f) === "shop"
    ? { store: ctx.shopStore, allowed: ctx.canManage, reason: ctx.disabledReason }
    : { store: ctx.accountStore, allowed: ctx.canManageAccount, reason: ctx.accountDisabledReason };

interface Resolved {
  value: string | null;
  source: ValueSource | null;
  updatedAt: string | null;
  undecryptable: boolean;
}

const resolveAll = cache(async (): Promise<Map<string, Resolved>> => {
  const ctx = await getSecretContext();
  const [shopRecords, accountRecords] = await Promise.all([
    ctx.shopStore ? ctx.shopStore.list() : [],
    ctx.accountStore ? (ctx.accountStore === ctx.shopStore ? null : ctx.accountStore.list()) : [],
  ]);
  const e = env();
  const out = new Map<string, Resolved>();
  for (const def of INTEGRATIONS) {
    for (const f of def.fields) {
      const records = fieldScope(f) === "shop" ? shopRecords : (accountRecords ?? shopRecords);
      const rec = records.find((r) => r.name === f.name);
      const panel = rec && ctx.key ? decryptSecret(rec.ciphertext, ctx.key, f.name) : null;
      // Mağazaya özel alanlarda ortam değişkeni yalnızca ilk (birincil) mağazaya uygulanır.
      const envAllowed = fieldScope(f) === "account" || ctx.shopName === ctx.accountShopName;
      const envValue = envAllowed ? ((e[f.name as keyof ServerEnv] as string | undefined) ?? null) : null;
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
  const [all, shop] = await Promise.all([resolveAll(), getActiveShop()]);
  return INTEGRATIONS.filter((d) => !d.onlyFor || d.onlyFor === shop.businessType).map((d) => {
    const fields: FieldStatus[] = d.fields.map((f) => {
      const r = all.get(f.name)!;
      return {
        name: f.name,
        label: f.label,
        kind: f.kind,
        scope: fieldScope(f),
        hint: f.hint,
        source: r.source,
        display: r.value ? maskValue(f, r.value) : null,
        updatedAt: r.updatedAt,
        undecryptable: r.undecryptable,
      };
    });
    const missing = fields.filter((f, k) => !f.source && !d.fields[k].optional).map((f) => f.name);
    return { key: d.key, name: d.name, purpose: d.purpose, phase: d.phase, note: d.note, fields, configured: missing.length === 0 && fields.some((f) => f.source), missing, liveVerified: false };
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
    else if (!f.optional) missing.push(f.label);
  }
  if (missing.length) return { ok: false, missing, message: `${d.name} anahtarı girilmedi (${missing.join(", ")}). Ayarlar → Entegrasyonlar'dan ekleyebilirsiniz.` };
  return { ok: true, values };
}

/** Panelden girilen değeri şifreleyip saklar. Çağıran taraf doğrulama ve yetkiyi kontrol eder. */
export async function storeIntegrationValue(name: string, value: string, actor: string) {
  const f = getField(name);
  if (!f) throw new Error(`Bilinmeyen entegrasyon alanı: ${name}`);
  const ctx = await getSecretContext();
  const t = storeFor(ctx, f);
  if (!t.store || !ctx.key || !t.allowed || t.reason) throw new Error(t.reason ?? "Anahtar kaydetme kapalı.");
  await t.store.set({ name, ciphertext: encryptSecret(value, ctx.key, name), hint: maskValue(f, value), updatedAt: new Date().toISOString(), updatedBy: actor });
}

export async function removeIntegrationValue(name: string) {
  const f = getField(name);
  if (!f) throw new Error(`Bilinmeyen entegrasyon alanı: ${name}`);
  const ctx = await getSecretContext();
  const t = storeFor(ctx, f);
  if (!t.store || !t.allowed) throw new Error(t.reason ?? "Anahtar silme kapalı.");
  await t.store.remove(name);
}
