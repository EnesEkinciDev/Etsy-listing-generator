/**
 * Migration'ları gömülü Postgres'te (PGlite) uygular ve kritik veritabanı
 * kurallarını doğrular. Supabase'e özgü şemalar (auth, storage) minimal
 * stub'larla taklit edilir.
 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const STUBS = `
create schema auth;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;
alter table storage.objects enable row level security;
`;

let db: PGlite;
const WS = "11111111-1111-1111-1111-111111111111";
const USER = "22222222-2222-2222-2222-222222222222";

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUBS);
  const dir = path.resolve(__dirname, "../../supabase/migrations");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(path.join(dir, f), "utf8"));
  }
  await db.exec(`
    insert into auth.users (id, email) values ('${USER}', 'owner@example.com');
    insert into workspaces (id, name) values ('${WS}', 'Vesper Fern');
    insert into workspace_members values ('${WS}', '${USER}', 'OWNER');
  `);
}, 60_000);

const product = async (type = "SEAMLESS_WALLPAPER", repeat: string | null = "STRAIGHT") =>
  (
    await db.query<{ id: string }>(
      `insert into products (workspace_id, sku, name, product_type, repeat_type) values ($1, $2, 'Test', $3, $4) returning id`,
      [WS, `VF-${Math.random().toString(36).slice(2, 8)}`, type, repeat],
    )
  ).rows[0].id;

describe("Supabase migration'ları", () => {
  it("tüm tablolar oluşturulur ve RLS etkindir", async () => {
    const r = await db.query<{ n: number }>(
      `select count(*)::int n from pg_tables where schemaname='public' and rowsecurity = false`,
    );
    expect(r.rows[0].n).toBe(0);
    const t = await db.query<{ n: number }>(`select count(*)::int n from pg_tables where schemaname='public'`);
    expect(t.rows[0].n).toBeGreaterThanOrEqual(40);
  });

  it("auth kullanıcısı için profil satırı oluşur", async () => {
    const r = await db.query(`select * from users where id = $1`, [USER]);
    expect(r.rows).toHaveLength(1);
  });

  it("ORIGINAL artwork güncellenemez ve silinemez", async () => {
    const pid = await product();
    const a = await db.query<{ id: string }>(
      `insert into artwork_assets (workspace_id, product_id, design_version, stage, file_name, storage_path, mime_type, bytes, sha256)
       values ($1, $2, 1, 'ORIGINAL', 'a.png', $3, 'image/png', 10, 'abc') returning id`,
      [WS, pid, `${WS}/${pid}/a.png`],
    );
    const id = a.rows[0].id;
    await expect(db.query(`update artwork_assets set sha256='zzz' where id=$1`, [id])).rejects.toThrow(/değiştirilemez/);
    await expect(db.query(`delete from artwork_assets where id=$1`, [id])).rejects.toThrow(/silinemez/);
  });

  it("activity_logs append-only", async () => {
    await db.query(`insert into activity_logs (workspace_id, actor_label, action, entity_type) values ($1,'test','x','y')`, [WS]);
    await expect(db.query(`delete from activity_logs`)).rejects.toThrow(/append-only/);
  });

  it("mural ürün seamless tekrar tipi alamaz", async () => {
    await expect(product("WALLPAPER_MURAL", "HALF_DROP")).rejects.toThrow();
    await expect(product("SEAMLESS_WALLPAPER", "NONE")).rejects.toThrow();
    await expect(product("WALLPAPER_MURAL", null)).resolves.toBeTruthy();
  });

  it("listing tag 20 karakteri ve 13 pozisyonu aşamaz", async () => {
    const pid = await product();
    const l = await db.query<{ id: string }>(`insert into etsy_listings (workspace_id, product_id) values ($1,$2) returning id`, [WS, pid]);
    const v = await db.query<{ id: string }>(
      `insert into listing_versions (workspace_id, listing_id, version, design_version, title, description) values ($1,$2,1,1,'t','d') returning id`,
      [WS, l.rows[0].id],
    );
    const vid = v.rows[0].id;
    await expect(
      db.query(`insert into listing_tags (workspace_id, listing_version_id, position, tag) values ($1,$2,1,$3)`, [WS, vid, "x".repeat(21)]),
    ).rejects.toThrow();
    await expect(
      db.query(`insert into listing_tags (workspace_id, listing_version_id, position, tag) values ($1,$2,14,'ok')`, [WS, vid]),
    ).rejects.toThrow();
  });

  it("RLS: üye olmayan kullanıcı ürünleri göremez, üye görür", async () => {
    await product();
    await db.exec(`create role app_user; grant usage on schema public to app_user; grant select on all tables in schema public to app_user;`);
    await db.exec(`set role app_user`);
    await db.exec(`select set_config('test.uid', '33333333-3333-3333-3333-333333333333', false)`);
    const outsider = await db.query<{ n: number }>(`select count(*)::int n from products`);
    await db.exec(`select set_config('test.uid', '${USER}', false)`);
    const member = await db.query<{ n: number }>(`select count(*)::int n from products`);
    await db.exec(`reset role`);
    expect(outsider.rows[0].n).toBe(0);
    expect(member.rows[0].n).toBeGreaterThan(0);
  });
  it("integration_secrets: üye bile okuyamaz (RLS politikası yok), düz metin reddedilir", async () => {
    await db.query(`insert into integration_secrets (workspace_id, name, ciphertext, hint) values ($1, 'ANTHROPIC_API_KEY', 'v1.a.b.c', '••••abcd')`, [WS]);
    await expect(
      db.query(`insert into integration_secrets (workspace_id, name, ciphertext, hint) values ($1, 'ETSY_API_KEY', 'duz-metin', 'x')`, [WS]),
    ).rejects.toThrow();
    await expect(
      db.query(`insert into integration_secrets (workspace_id, name, ciphertext, hint) values ($1, 'kucuk harf', 'v1.a.b.c', 'x')`, [WS]),
    ).rejects.toThrow();
    await db.exec(`create role secret_probe; grant usage on schema public to secret_probe; grant select, insert, update, delete on integration_secrets to secret_probe;`);
    await db.exec(`set role secret_probe`);
    await db.exec(`select set_config('test.uid', '${USER}', false)`);
    const seen = await db.query<{ n: number }>(`select count(*)::int n from integration_secrets`);
    const del = await db.query(`delete from integration_secrets`);
    await db.exec(`reset role`);
    expect(seen.rows[0].n).toBe(0);
    expect(del.affectedRows ?? 0).toBe(0);
    const still = await db.query<{ n: number }>(`select count(*)::int n from integration_secrets`);
    expect(still.rows[0].n).toBe(1);
  });
});
