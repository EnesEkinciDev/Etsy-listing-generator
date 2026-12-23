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

  it("Faz 2/3: katalogda VERIFIED için tarih + kaynak zorunlu", async () => {
    await expect(db.query(`insert into supplier_catalog (workspace_id, verification) values ($1, 'VERIFIED')`, [WS])).rejects.toThrow();
    const ok = await db.query<{ verification: string }>(
      `insert into supplier_catalog (workspace_id, verification, last_verified_at, verification_source, minimum_dpi)
       values ($1, 'VERIFIED', now(), 'Printseekers quote', 150) returning verification`,
      [WS],
    );
    expect(ok.rows[0].verification).toBe("VERIFIED");
    const def = await db.query<{ verification: string }>(`insert into supplier_catalog (workspace_id) values ($1) returning verification`, [WS]);
    expect(def.rows[0].verification).toBe("UNVERIFIED");
  });

  it("Faz 2/3: veri kaynağı silinince kanıt korunur, bağlantı boşalır; boş kanıt reddedilir", async () => {
    const ds = (await db.query<{ id: string }>(`insert into data_sources (workspace_id, name, kind) values ($1, 'eRank', 'CSV') returning id`, [WS])).rows[0].id;
    const ev = (
      await db.query<{ id: string }>(
        `insert into market_research (workspace_id, data_source_id, collected_at, metric_name, metric_value, metric_definition, is_estimate)
         values ($1, $2, now(), 'searches', 100, 'eRank monthly searches', true) returning id`,
        [WS, ds],
      )
    ).rows[0].id;
    await db.query(`delete from data_sources where id = $1`, [ds]);
    const row = await db.query<{ data_source_id: string | null }>(`select data_source_id from market_research where id = $1`, [ev]);
    expect(row.rows[0].data_source_id).toBeNull();
    await expect(
      db.query(`insert into market_research (workspace_id, collected_at, metric_name, metric_definition, is_estimate) values ($1, now(), 'x', 'y', false)`, [WS]),
    ).rejects.toThrow();
  });

  it("Faz 2/3: fırsat ürüne bağlanır, durum ve QC değerleri kısıtlıdır", async () => {
    const pid = await product();
    const opp = await db.query<{ id: string }>(`insert into product_opportunities (workspace_id, concept, product_id, status) values ($1, 'x', $2, 'CONVERTED') returning id`, [WS, pid]);
    expect(opp.rows).toHaveLength(1);
    await expect(db.query(`insert into product_opportunities (workspace_id, concept, status) values ($1, 'x', 'WHATEVER')`, [WS])).rejects.toThrow();
    await expect(
      db.query(`insert into quality_control_results (workspace_id, product_id, check_type, check_name, severity) values ($1, $2, 'PRINT', 'SEAM', 'LOUD')`, [WS, pid]),
    ).rejects.toThrow();
    await expect(db.query(`insert into design_versions (workspace_id, product_id, version, status) values ($1, $2, 1, 'SHIPPED')`, [WS, pid])).rejects.toThrow();
    await db.query(`insert into design_versions (workspace_id, product_id, version, status, brief) values ($1, $2, 1, 'PROMPT_READY', '{"motifs":["peony"]}')`, [WS, pid]);
    await expect(db.query(`insert into design_versions (workspace_id, product_id, version) values ($1, $2, 1)`, [WS, pid])).rejects.toThrow();
  });
  it("Faz 4: AI oda bayrağı kaynakla tutarlı, onaylı mockup kaynak hash'i ister, şablon silinince geçmiş korunur", async () => {
    await expect(
      db.query(`insert into mockup_templates (workspace_id, scene, room_source, room_image_is_ai_generated) values ($1, 'NURSERY', 'REAL_PHOTO', true)`, [WS]),
    ).rejects.toThrow();
    const tpl = (
      await db.query<{ id: string }>(
        `insert into mockup_templates (workspace_id, scene, room_source, room_image_is_ai_generated, wall_quad, occlusion_polygons, wall_width_in, wall_height_in)
         values ($1, 'AMERICAN_LIVING_ROOM', 'AI_GENERATED', true, '[[0,0],[10,0],[10,10],[0,10]]', '[]', 120, 96) returning id`,
        [WS],
      )
    ).rows[0].id;
    const pid = await product();
    const art = (
      await db.query<{ id: string }>(
        `insert into artwork_assets (workspace_id, product_id, design_version, stage, file_name, storage_path, mime_type, bytes, sha256)
         values ($1, $2, 1, 'ORIGINAL', 'a.png', 'p/a.png', 'image/png', 10, 'abc') returning id`,
        [WS, pid],
      )
    ).rows[0].id;
    const job = (
      await db.query<{ id: string }>(
        `insert into mockup_jobs (workspace_id, product_id, template_id, source_asset_id, source_sha256, status) values ($1, $2, $3, $4, 'abc', 'SUCCEEDED') returning id`,
        [WS, pid, tpl, art],
      )
    ).rows[0].id;
    const insertAsset = (status: string, src: string | null, role = "HERO", format = "LANDSCAPE_4_3") =>
      db.query<{ id: string }>(
        `insert into mockup_assets (workspace_id, mockup_job_id, product_id, template_id, design_version, role, format, storage_path, width_px, height_px, status, source_sha256, sha256)
         values ($1, $2, $3, $4, 1, $5, $6, 'm.jpg', 3200, 2400, $7, $8, 'def') returning id`,
        [WS, job, pid, tpl, role, format, status, src],
      );
    await expect(insertAsset("APPROVED", null)).rejects.toThrow();
    await expect(insertAsset("COMPOSITED", "abc", "BANNER")).rejects.toThrow();
    await expect(insertAsset("COMPOSITED", "abc", "HERO", "PORTRAIT")).rejects.toThrow();
    const m = (await insertAsset("APPROVED", "abc")).rows[0].id;
    await db.query(`delete from mockup_templates where id = $1`, [tpl]);
    const j = await db.query<{ template_id: string | null }>(`select template_id from mockup_jobs where id = $1`, [job]);
    expect(j.rows[0].template_id).toBeNull();
    const a = await db.query<{ template_id: string | null; status: string }>(`select template_id, status from mockup_assets where id = $1`, [m]);
    expect(a.rows[0]).toEqual({ template_id: null, status: "APPROVED" });
  });

  it("Çoklu mağaza: SKU ön eki mağazaya göre, yeni mağazayı yalnızca sahip açar, veri mağazalar arası görünmez", async () => {
    await db.exec(`select set_config('test.uid', '${USER}', false)`);
    const vf = await db.query<{ sku: string }>(`select next_product_sku($1) sku`, [WS]);
    expect(vf.rows[0].sku).toMatch(/^VF-\d{4}$/);
    const shop = await db.query<{ id: string }>(`select create_shop('MinorDeitiesUS', 'FIGURE_3D', 'MD') id`);
    const md = shop.rows[0].id;
    const sku = await db.query<{ sku: string }>(`select next_product_sku($1) sku`, [md]);
    expect(sku.rows[0].sku).toMatch(/^MD-\d{4}$/);
    const role = await db.query<{ role: string }>(`select role from workspace_members where workspace_id = $1 and user_id = $2`, [md, USER]);
    expect(role.rows[0].role).toBe("OWNER");
    await expect(db.query(`select create_shop('X', 'CANDLES', 'XX')`)).rejects.toThrow();
    await expect(db.query(`select create_shop('Y', 'FIGURE_3D', 'toolong')`)).rejects.toThrow();
    // Hiçbir mağazanın sahibi olmayan kullanıcı mağaza açamaz
    await db.exec(`select set_config('test.uid', '44444444-4444-4444-4444-444444444444', false)`);
    await expect(db.query(`select create_shop('Z', 'FIGURE_3D', 'ZZ')`)).rejects.toThrow(/sahipleri/);
    await db.exec(`select set_config('test.uid', '', false)`);

    // Figür ürünü + kimlik + varyasyon
    const fig = (
      await db.query<{ id: string }>(`insert into products (workspace_id, sku, name, product_type) values ($1, 'MD-9001', 'Apollo', 'FIGURE') returning id`, [md])
    ).rows[0].id;
    const size = (
      await db.query<{ id: string }>(
        `insert into product_sizes (workspace_id, kind, label, width_in, height_in, verification) values ($1, 'FIGURE_HEIGHT', '8 inch / 20.3 cm', 8, 8, 'VERIFIED') returning id`,
        [md],
      )
    ).rows[0].id;
    await db.query(`insert into figure_specs (workspace_id, product_id, design_origin, ip_category) values ($1, $2, 'LICENSED_STL', 'PUBLIC_DOMAIN')`, [md, fig]);
    await expect(db.query(`insert into figure_specs (workspace_id, product_id) values ($1, $2)`, [md, fig])).rejects.toThrow();
    await expect(
      db.query(`update figure_specs set license_verification = 'VERIFIED' where product_id = $1`, [fig]),
    ).rejects.toThrow();
    await expect(db.query(`update figure_specs set finishes = '{GLOSSY}' where product_id = $1`, [fig])).rejects.toThrow();
    await db.query(
      `insert into figure_variants (workspace_id, product_id, size_id, finish, print_material, material_qty, price) values ($1, $2, $3, 'UNPAINTED', 'RESIN', 120, 160)`,
      [md, fig, size],
    );
    await expect(
      db.query(`insert into figure_variants (workspace_id, product_id, size_id, finish) values ($1, $2, $3, 'UNPAINTED')`, [md, fig, size]),
    ).rejects.toThrow();
    await expect(
      db.query(`insert into figure_variants (workspace_id, product_id, size_id, finish, paint_hours) values ($1, $2, $3, 'PAINTED', -1)`, [md, fig, size]),
    ).rejects.toThrow();
    await expect(
      db.query(`insert into figure_variants (workspace_id, product_id, size_id, finish, paint_hours) values ($1, $2, $3, 'UNPAINTED', 2)`, [md, fig, size]),
    ).rejects.toThrow();

    // RLS: yalnızca MD üyesi görür
    await db.exec(`create role shop_probe; grant usage on schema public to shop_probe; grant select on all tables in schema public to shop_probe;`);
    await db.query(`insert into auth.users (id, email) values ('55555555-5555-5555-5555-555555555555', 'other@example.com')`);
    await db.query(`insert into workspace_members values ($1, '55555555-5555-5555-5555-555555555555', 'EDITOR')`, [WS]);
    await db.exec(`set role shop_probe`);
    await db.exec(`select set_config('test.uid', '55555555-5555-5555-5555-555555555555', false)`);
    const other = await db.query<{ n: number }>(`select count(*)::int n from figure_variants`);
    const ws = await db.query<{ n: number }>(`select count(*)::int n from workspaces`);
    await db.exec(`select set_config('test.uid', '${USER}', false)`);
    const owner = await db.query<{ n: number }>(`select count(*)::int n from figure_variants`);
    await db.exec(`reset role`);
    await db.exec(`select set_config('test.uid', '', false)`);
    expect(other.rows[0].n).toBe(0);
    expect(ws.rows[0].n).toBe(1);
    expect(owner.rows[0].n).toBe(1);
  });

  it("Faz 5: ilan sürümü tag/başlık/durum kuralları, onay geçerli rapor ister, yayın kullanıcı ister", async () => {
    const pid = await product();
    const l = (await db.query<{ id: string }>(`insert into etsy_listings (workspace_id, product_id) values ($1,$2) returning id`, [WS, pid])).rows[0].id;
    await expect(db.query(`insert into etsy_listings (workspace_id, product_id) values ($1,$2)`, [WS, pid])).rejects.toThrow();
    const ins = (version: number, extra: string, vals: unknown[] = []) =>
      db.query(
        `insert into listing_versions (workspace_id, listing_id, version, design_version, title, description${extra ? ", " + extra.split("=")[0] : ""}) values ($1,$2,$3,1,'Moody Peony Wallpaper','d'${extra ? ", " + extra.split("=")[1] : ""}) returning id`,
        [WS, l, version, ...vals],
      );
    await expect(ins(1, "tags=$4", [["x".repeat(21)]])).rejects.toThrow();
    await expect(ins(1, "tags=$4", [Array.from({ length: 14 }, (_, i) => `tag ${i}`)])).rejects.toThrow();
    await expect(ins(1, "status=$4", ["PUBLISHED"])).rejects.toThrow();
    await expect(ins(1, "status=$4", ["APPROVED"])).rejects.toThrow();
    const ok = await ins(1, "tags=$4", [["dark floral", "peony wallpaper"]]);
    const vid = (ok.rows[0] as { id: string }).id;
    await expect(db.query(`update listing_versions set title = $2 where id = $1`, [vid, "t".repeat(141)])).rejects.toThrow();
    await expect(db.query(`update listing_versions set status = 'APPROVED', approved_at = now(), validation_report = '{"valid": false}' where id = $1`, [vid])).rejects.toThrow();
    await db.query(`update listing_versions set status = 'APPROVED', approved_at = now(), validation_report = '{"valid": true}' where id = $1`, [vid]);
    await expect(db.query(`update etsy_listings set state = 'ACTIVE' where id = $1`, [l])).rejects.toThrow();
    await expect(db.query(`update etsy_listings set state = 'LIVE' where id = $1`, [l])).rejects.toThrow();
  });

  it("Faz 6: Pinterest içerik kuralları — 2:3 format, uzunluk, onay/zamanlama/yayın kaydı, eksik metrik NULL, pano", async () => {
    const pid = await product();
    const art = (
      await db.query<{ id: string }>(
        `insert into artwork_assets (workspace_id, product_id, design_version, stage, file_name, storage_path, mime_type, bytes, sha256)
         values ($1, $2, 1, 'ORIGINAL', 'p.png', 'p/p.png', 'image/png', 10, 'abc') returning id`,
        [WS, pid],
      )
    ).rows[0].id;
    const job = (await db.query<{ id: string }>(`insert into mockup_jobs (workspace_id, product_id, source_asset_id, source_sha256, status) values ($1,$2,$3,'abc','SUCCEEDED') returning id`, [WS, pid, art])).rows[0].id;
    const m = (
      await db.query<{ id: string }>(
        `insert into mockup_assets (workspace_id, mockup_job_id, product_id, design_version, role, format, storage_path, width_px, height_px, status, source_sha256, sha256)
         values ($1,$2,$3,1,'PINTEREST','PORTRAIT_2_3','pin.jpg',1000,1500,'APPROVED','abc','def') returning id`,
        [WS, job, pid],
      )
    ).rows[0].id;
    const ins = (cols: string, vals: unknown[]) =>
      db.query<{ id: string }>(
        `insert into pinterest_content (workspace_id, product_id, content_type, title, description${cols ? ", " + cols : ""}) values ($1,$2,'PRODUCT_SHOWCASE','Moody Peony Wallpaper','Desc'${vals.map((_, k) => `, $${k + 3}`).join("")}) returning id`,
        [WS, pid, ...vals],
      );
    await expect(db.query(`insert into pinterest_content (workspace_id, product_id, content_type, title, description) values ($1,$2,'SPAM','t','d')`, [WS, pid])).rejects.toThrow();
    await expect(ins("title", ["t".repeat(101)])).rejects.toThrow();
    await expect(db.query(`insert into pinterest_content (workspace_id, product_id, content_type, title, description) values ($1,$2,'SEASONAL','t',$3)`, [WS, pid, "d".repeat(801)])).rejects.toThrow();
    await expect(ins("destination_url", ["http://www.etsy.com/listing/1"])).rejects.toThrow();
    await expect(ins("status", ["APPROVED"])).rejects.toThrow();
    const c = (await ins("mockup_asset_id, destination_url", [m, "https://www.etsy.com/listing/1234567"])).rows[0].id;
    await db.query(`update pinterest_content set status = 'APPROVED', approved_at = now(), approved_by = $2 where id = $1`, [c, USER]);
    await expect(db.query(`update pinterest_content set status = 'SCHEDULED' where id = $1`, [c])).rejects.toThrow();
    await db.query(`update pinterest_content set status = 'SCHEDULED', scheduled_for = now() + interval '1 day' where id = $1`, [c]);
    await expect(db.query(`update pinterest_content set status = 'PUBLISHED', published_at = now() where id = $1`, [c])).rejects.toThrow();
    await expect(db.query(`update pinterest_content set status = 'PUBLISHED', published_at = now(), published_by = $2, publish_method = 'BOT' where id = $1`, [c, USER])).rejects.toThrow();
    await db.query(`update pinterest_content set status = 'PUBLISHED', published_at = now(), published_by = $2, publish_method = 'MANUAL' where id = $1`, [c, USER]);

    await db.query(`insert into pinterest_pin_metrics (workspace_id, content_id, period_start, period_end, impressions, source) values ($1,$2,'2026-12-01','2026-12-07',100,'CSV')`, [WS, c]);
    const mrow = await db.query<{ saves: number | null }>(`select saves from pinterest_pin_metrics where content_id = $1`, [c]);
    expect(mrow.rows[0].saves).toBeNull();
    await expect(db.query(`insert into pinterest_pin_metrics (workspace_id, content_id, period_start, period_end, impressions, source) values ($1,$2,'2026-12-01','2026-12-07',5,'CSV')`, [WS, c])).rejects.toThrow();
    await expect(db.query(`insert into pinterest_pin_metrics (workspace_id, content_id, period_start, period_end, saves, source) values ($1,$2,'2026-12-08','2026-12-01',1,'CSV')`, [WS, c])).rejects.toThrow();
    await expect(db.query(`insert into pinterest_pin_metrics (workspace_id, content_id, period_start, period_end, saves, source) values ($1,$2,'2026-12-08','2026-12-09',-1,'CSV')`, [WS, c])).rejects.toThrow();

    const b = (await db.query<{ id: string }>(`insert into pinterest_boards (workspace_id, name, topics) values ($1,'Moody Bedroom','{bedroom}') returning id`, [WS])).rows[0].id;
    await expect(db.query(`insert into pinterest_boards (workspace_id, name) values ($1,'Moody Bedroom')`, [WS])).rejects.toThrow();
    await db.query(`update pinterest_content set board_id = $2 where id = $1`, [c, b]);
    await db.query(`DELETE FROM pinterest_boards WHERE id = $1`, [b]);
    const after = await db.query<{ board_id: string | null }>(`select board_id from pinterest_content where id = $1`, [c]);
    expect(after.rows[0].board_id).toBeNull();
  });

  it("Ekip + 3D müşteri portalı: modül yetkisi, müşteri yalnızca kendi kaydını görür, ekip alanlarını değiştiremez", async () => {
    const CLIENT_USER = "66666666-6666-6666-6666-666666666666";
    const OTHER_CLIENT_USER = "77777777-7777-7777-7777-777777777777";
    const LIMITED = "88888888-8888-8888-8888-888888888888";
    await db.query(`insert into auth.users (id, email) values ($1,'c1@example.com'),($2,'c2@example.com'),($3,'ed@example.com')`, [CLIENT_USER, OTHER_CLIENT_USER, LIMITED]);
    await expect(db.query(`insert into workspace_members values ($1, $2, 'EDITOR', now(), array['nope'])`, [WS, LIMITED])).rejects.toThrow();
    await db.query(`insert into workspace_members (workspace_id, user_id, role, modules) values ($1, $2, 'EDITOR', array['products'])`, [WS, LIMITED]);
    const c1 = (await db.query<{ id: string }>(`insert into figure_clients (workspace_id, name) values ($1,'Client One') returning id`, [WS])).rows[0].id;
    const c2 = (await db.query<{ id: string }>(`insert into figure_clients (workspace_id, name) values ($1,'Client Two') returning id`, [WS])).rows[0].id;
    await db.query(`insert into client_users (client_id, user_id, workspace_id) values ($1,$2,$3),($4,$5,$3)`, [c1, CLIENT_USER, WS, c2, OTHER_CLIENT_USER]);
    await db.query(`insert into client_orders (workspace_id, client_id, dedupe_key, external_order_id) values ($1,$2,'T:1','1'),($1,$3,'T:2','2')`, [WS, c1, c2]);
    // workspace uyuşmazlığı reddedilir
    const ws2 = (await db.query<{ id: string }>(`insert into workspaces (name) values ('Başka') returning id`)).rows[0].id;
    await expect(db.query(`insert into client_orders (workspace_id, client_id, dedupe_key) values ($1,$2,'T:x')`, [ws2, c1])).rejects.toThrow();
    // ay ilk gün olmalı
    await expect(db.query(`insert into client_earnings (workspace_id, client_id, period_month) values ($1,$2,'2026-11-15')`, [WS, c1])).rejects.toThrow();

    await db.exec(`create role portal_probe; grant usage on schema public to portal_probe; grant select, insert, update, delete on all tables in schema public to portal_probe;`);
    await db.exec(`set role portal_probe`);
    const as = (uid: string) => db.query(`select set_config('test.uid', $1, false)`, [uid]);

    await as(CLIENT_USER);
    const ownOrders = await db.query<{ n: number }>(`select count(*)::int n from client_orders`);
    const ownClients = await db.query<{ n: number }>(`select count(*)::int n from figure_clients`);
    const products = await db.query<{ n: number }>(`select count(*)::int n from products`);
    // müşteri sipariş ekler: durum zorla RECEIVED, başka müşteriye ekleyemez, durumu güncelleyemez
    await db.query(`insert into client_orders (workspace_id, client_id, dedupe_key, status, tracking_code) values ($1,$2,'T:3','SHIPPED','X')`, [WS, c1]);
    await expect(db.query(`insert into client_orders (workspace_id, client_id, dedupe_key) values ($1,$2,'T:4')`, [WS, c2])).rejects.toThrow();
    const upd = await db.query(`update client_orders set status = 'SHIPPED'`);
    // kazanç: üretim payını yazamaz
    await db.query(`insert into client_earnings (workspace_id, client_id, period_month, gross_sales, our_share) values ($1,$2,'2026-11-01',100,999)`, [WS, c1]);
    await as(LIMITED);
    const limitedSees = await db.query<{ n: number }>(`select count(*)::int n from client_orders`);
    await as(USER);
    const ownerSees = await db.query<{ n: number }>(`select count(*)::int n from client_orders`);
    await db.query(`update client_earnings set our_share = 40 where client_id = $1`, [c1]);
    await as(CLIENT_USER);
    await db.query(`update client_earnings set our_share = 0, gross_sales = 120 where client_id = $1`, [c1]);
    // sahip son OWNER rolünü düşüremez
    await as(USER);
    const lastOwner = db.query(`update workspace_members set role = 'EDITOR' where user_id = $1 and workspace_id = $2`, [USER, WS]);
    await expect(lastOwner).rejects.toThrow();
    await db.exec(`reset role`);
    await db.exec(`select set_config('test.uid', '', false)`);

    expect(ownOrders.rows[0].n).toBe(1);
    expect(ownClients.rows[0].n).toBe(1);
    expect(products.rows[0].n).toBe(0);
    expect(upd.affectedRows ?? 0).toBe(0);
    expect(limitedSees.rows[0].n).toBe(0);
    expect(ownerSees.rows[0].n).toBe(3);
    const t3 = await db.query<{ status: string; tracking_code: string | null; uploaded_by: string }>(`select status, tracking_code, uploaded_by from client_orders where dedupe_key = 'T:3'`);
    expect(t3.rows[0]).toEqual({ status: "RECEIVED", tracking_code: null, uploaded_by: CLIENT_USER });
    const e = await db.query<{ our_share: string; gross_sales: string }>(`select our_share, gross_sales from client_earnings where client_id = $1`, [c1]);
    expect(Number(e.rows[0].our_share)).toBe(40);
    expect(Number(e.rows[0].gross_sales)).toBe(120);
  });

  it("Fiyat listesi: tutar veritabanında hesaplanır, müşteri tutarı değiştiremez, yalnızca kendi + varsayılan fiyatları görür", async () => {
    const CU = "99999999-9999-9999-9999-999999999999";
    await db.query(`insert into auth.users (id, email) values ($1,'price-client@example.com')`, [CU]);
    const c = (await db.query<{ id: string }>(`insert into figure_clients (workspace_id, name) values ($1,'Price Client') returning id`, [WS])).rows[0].id;
    const other = (await db.query<{ id: string }>(`insert into figure_clients (workspace_id, name) values ($1,'Other Price Client') returning id`, [WS])).rows[0].id;
    await db.query(`insert into client_users (client_id, user_id, workspace_id) values ($1,$2,$3)`, [c, CU, WS]);
    await expect(db.query(`insert into client_price_rules (workspace_id, label, unit_price) values ($1,'Bos kural',5)`, [WS])).rejects.toThrow();
    const rule = async (label: string, clientId: string | null, sku: string | null, keyword: string | null, vkw: string | null, price: number) =>
      (
        await db.query<{ id: string }>(
          `insert into client_price_rules (workspace_id, label, client_id, sku, keyword, variation_keyword, unit_price) values ($1,$2,$3,$4,$5,$6,$7) returning id`,
          [WS, label, clientId, sku, keyword, vkw, price],
        )
      ).rows[0].id;
    await rule("Kratos", null, null, "kratos", null, 30);
    const kw12 = await rule("Kratos 12", null, null, "kratos", "12 inch", 45);
    const sku = await rule("SKU", null, "MD-0001", null, null, 50);
    const own = await rule("Own Athena", c, null, "athena", null, 20);
    await rule("Other", other, null, "zeus", null, 1);

    await db.exec(`create role price_probe; grant usage on schema public to price_probe; grant select, insert, update, delete on all tables in schema public to price_probe;`);
    await db.exec(`set role price_probe`);
    await db.query(`select set_config('test.uid', $1, false)`, [CU]);
    const visible = await db.query<{ label: string }>(`select label from client_price_rules order by label`);
    type Priced = { amount_due: string | null; unit_price: string | null; price_rule_id: string | null; price_manual: boolean };
    const order = (key: string, o: { sku?: string; item?: string; variations?: string; qty?: number; amount?: number; manual?: boolean; ruleId?: string }) =>
      db.query<Priced>(
        `insert into client_orders (workspace_id, client_id, dedupe_key, sku, item_name, variations, quantity, amount_due, price_manual, price_rule_id)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning amount_due, unit_price, price_rule_id, price_manual`,
        [WS, c, key, o.sku ?? null, o.item ?? null, o.variations ?? null, o.qty ?? null, o.amount ?? null, o.manual ?? false, o.ruleId ?? null],
      );
    const a = await order("P:1", { item: "Kratos Figure", variations: "Size: 12 inch", qty: 2, amount: 1, manual: true });
    const b = await order("P:2", { sku: "md-0001", item: "Kratos", qty: 1 });
    const d = await order("P:3", { item: "Athena Bust" });
    const e = await order("P:4", { item: "Unknown thing" });
    const f = await order("P:5", { item: "Whatever", qty: 3, ruleId: sku });
    await db.exec(`reset role`);
    await db.exec(`select set_config('test.uid', '', false)`);

    expect(visible.rows.map((r) => r.label)).toEqual(["Kratos", "Kratos 12", "Own Athena", "SKU"]);
    expect(a.rows[0]).toMatchObject({ price_rule_id: kw12, price_manual: false });
    expect(Number(a.rows[0].amount_due)).toBe(90);
    expect(b.rows[0].price_rule_id).toBe(sku);
    expect(d.rows[0].price_rule_id).toBe(own);
    expect(e.rows[0]).toMatchObject({ amount_due: null, unit_price: null, price_rule_id: null });
    expect(Number(f.rows[0].amount_due)).toBe(150);
  });
  it("Fiyat yönetimi yetkisi ve AI promptları: yalnızca yetkili fiyat yazar, elle tutar korunur, promptu yalnızca sahip yazar", async () => {
    const PRICER = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    const MEMBER = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    await db.query(`insert into auth.users (id, email) values ($1,'pricer@example.com'),($2,'member@example.com')`, [PRICER, MEMBER]);
    await expect(db.query(`insert into workspace_members (workspace_id, user_id, role, permissions) values ($1,$2,'EDITOR',array['nope'])`, [WS, PRICER])).rejects.toThrow();
    await db.query(`insert into workspace_members (workspace_id, user_id, role, permissions) values ($1,$2,'EDITOR',array['price-management']),($1,$3,'EDITOR',default)`, [WS, PRICER, MEMBER]);
    const c = (await db.query<{ id: string }>(`insert into figure_clients (workspace_id, name) values ($1,'Perm Client') returning id`, [WS])).rows[0].id;
    const o = (await db.query<{ id: string }>(`insert into client_orders (workspace_id, client_id, dedupe_key, item_name) values ($1,$2,'PERM:1','Nothing matches') returning id`, [WS, c])).rows[0].id;

    await db.exec(`create role perm_probe; grant usage on schema public to perm_probe; grant select, insert, update, delete on all tables in schema public to perm_probe;`);
    await db.exec(`set role perm_probe`);
    const as = (uid: string) => db.query(`select set_config('test.uid', $1, false)`, [uid]);
    const insRule = (label: string) => db.query(`insert into client_price_rules (workspace_id, label, keyword, unit_price) values ($1,$2,'perm',10)`, [WS, label]);

    await as(MEMBER);
    const memberSees = await db.query<{ n: number }>(`select count(*)::int n from client_price_rules`);
    const memberInsert = insRule("Member rule").then(() => "ok", () => "denied");
    const memberInsertResult = await memberInsert;
    // elle tutar giremez; elle olmayan satırda durum güncelleyebilir
    const memberManual = await db.query(`update client_orders set price_manual = true, amount_due = 5 where id = $1`, [o]).then(() => "ok", () => "denied");
    await db.query(`update client_orders set status = 'IN_PRODUCTION' where id = $1`, [o]);
    // promptu okuyabilir ama yazamaz
    const memberPrompt = await db.query(`insert into ai_prompts (workspace_id, prompt_key, instructions) values ($1,'LISTING','Member tries to change the prompt text.')`, [WS]).then(() => "ok", () => "denied");

    await as(PRICER);
    await insRule("Pricer rule");
    const pricerUpdate = await db.query(`update client_price_rules set unit_price = 12 where label = 'Pricer rule'`);
    await db.query(`update client_orders set price_manual = true, amount_due = 7 where id = $1`, [o]);
    const pricerPrompt = await db.query(`insert into ai_prompts (workspace_id, prompt_key, instructions) values ($1,'LISTING','Pricer tries to change the prompt text.')`, [WS]).then(() => "ok", () => "denied");

    await as(MEMBER);
    const memberDelete = await db.query(`delete from client_price_rules where label = 'Pricer rule'`);
    const memberOverwrite = await db.query(`update client_orders set amount_due = 1 where id = $1`, [o]).then(() => "ok", () => "denied");

    await as(USER);
    await db.query(`insert into ai_prompts (workspace_id, prompt_key, instructions) values ($1,'LISTING','Write in a warm, cozy voice for US renters.')`, [WS]);
    const shortPrompt = await db.query(`update ai_prompts set instructions = 'short' where workspace_id = $1`, [WS]).then(() => "ok", () => "denied");
    await as(MEMBER);
    const memberReadsPrompt = await db.query<{ instructions: string }>(`select instructions from ai_prompts`);
    await db.exec(`reset role`);
    await db.exec(`select set_config('test.uid', '', false)`);

    expect(memberSees.rows[0].n).toBeGreaterThan(0); // fiyat listesini görür
    expect(memberInsertResult).toBe("denied");
    expect(memberManual).toBe("denied");
    expect(memberPrompt).toBe("denied");
    expect(pricerUpdate.affectedRows).toBe(1);
    expect(pricerPrompt).toBe("denied");
    expect(memberDelete.affectedRows ?? 0).toBe(0);
    expect(memberOverwrite).toBe("denied");
    expect(shortPrompt).toBe("denied");
    expect(memberReadsPrompt.rows.map((r) => r.instructions)).toEqual(["Write in a warm, cozy voice for US renters."]);
    const order = await db.query<{ amount_due: string; price_manual: boolean; status: string }>(`select amount_due, price_manual, status from client_orders where id = $1`, [o]);
    expect(order.rows[0]).toMatchObject({ price_manual: true, status: "IN_PRODUCTION" });
    expect(Number(order.rows[0].amount_due)).toBe(7);
    const rule = await db.query<{ unit_price: string }>(`select unit_price from client_price_rules where label = 'Pricer rule'`);
    expect(Number(rule.rows[0].unit_price)).toBe(12);
  });
  it("Prompt yönetimi yetkisi: yetkili düzenleyici promptu yazar, diğer düzenleyici yazamaz ama okur", async () => {
    const PROMPTER = "cccccccc-cccc-cccc-cccc-cccccccccccc";
    const OTHER = "dddddddd-dddd-dddd-dddd-dddddddddddd";
    await db.query(`insert into auth.users (id, email) values ($1,'prompter@example.com'),($2,'other@example.com')`, [PROMPTER, OTHER]);
    await db.query(`insert into workspace_members (workspace_id, user_id, role, permissions) values ($1,$2,'EDITOR',array['prompt-management']),($1,$3,'VIEWER',array[]::text[])`, [WS, PROMPTER, OTHER]);
    await db.exec(`create role prompt_probe; grant usage on schema public to prompt_probe; grant select, insert, update, delete on all tables in schema public to prompt_probe;`);
    await db.exec(`set role prompt_probe`);
    const as = (uid: string) => db.query(`select set_config('test.uid', $1, false)`, [uid]);
    await as(PROMPTER);
    const upd = await db.query(`update ai_prompts set instructions = 'Prompter writes a new playful voice here.' where workspace_id = $1`, [WS]);
    await as(OTHER);
    const otherUpd = await db.query(`update ai_prompts set instructions = 'Viewer tries to overwrite the prompt.' where workspace_id = $1`, [WS]);
    const otherRead = await db.query<{ instructions: string }>(`select instructions from ai_prompts where workspace_id = $1`, [WS]);
    await db.exec(`reset role`);
    await db.exec(`select set_config('test.uid', '', false)`);
    expect(upd.affectedRows).toBe(1);
    expect(otherUpd.affectedRows ?? 0).toBe(0);
    expect(otherRead.rows[0].instructions).toBe("Prompter writes a new playful voice here.");
  });

  it("3D boyları: boy maliyeti müşteriye kapalı, boy fiyatı siparişte hesaplanır, müşteri etkin boyları görür", async () => {
    const CU = "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee";
    await db.query(`insert into auth.users (id, email) values ($1,'size-client@example.com')`, [CU]);
    const c = (await db.query<{ id: string }>(`insert into figure_clients (workspace_id, name) values ($1,'Size Client') returning id`, [WS])).rows[0].id;
    await db.query(`insert into client_users (client_id, user_id, workspace_id) values ($1,$2,$3)`, [c, CU, WS]);
    const size = async (label: string, h: number, active = true) =>
      (await db.query<{ id: string }>(`insert into product_sizes (workspace_id, kind, label, width_in, height_in, active) values ($1,'FIGURE_HEIGHT',$2,$3,$3,$4) returning id`, [WS, label, h, active])).rows[0].id;
    const s12 = await size("12 inch / 30.5 cm", 12);
    const s8 = await size("8 inch / 20.3 cm", 8);
    await size("99 inch (pasif)", 99, false);
    await db.query(`insert into figure_size_costs (workspace_id, size_id, finish, material_cost, print_cost) values ($1,$2,'PAINTED',5,3)`, [WS, s12]);
    // boyasızda boyama maliyeti olmaz; aynı boy+bitiş iki kez olmaz; başka mağazanın boyu reddedilir
    await expect(db.query(`insert into figure_size_costs (workspace_id, size_id, finish, paint_cost) values ($1,$2,'UNPAINTED',4)`, [WS, s12])).rejects.toThrow();
    await expect(db.query(`insert into figure_size_costs (workspace_id, size_id, finish) values ($1,$2,'PAINTED')`, [WS, s12])).rejects.toThrow();
    const ws2 = (await db.query<{ id: string }>(`insert into workspaces (name) values ('Size WS2') returning id`)).rows[0].id;
    await expect(db.query(`insert into figure_size_costs (workspace_id, size_id, finish) values ($1,$2,'PAINTED')`, [ws2, s8])).rejects.toThrow();
    // boy kuralı: SKU/kelime olmadan geçerli; bitiş boy ister
    const rule = (label: string, sizeId: string | null, finish: string | null, price: number, clientId: string | null = null, keyword: string | null = null) =>
      db.query<{ id: string }>(`insert into client_price_rules (workspace_id, label, client_id, keyword, size_id, finish, unit_price) values ($1,$2,$3,$4,$5,$6,$7) returning id`, [WS, label, clientId, keyword, sizeId, finish, price]);
    await expect(rule("Bitiş tek başına", null, "PAINTED", 1)).rejects.toThrow();
    const p12 = (await rule("12 boyalı", s12, "PAINTED", 60)).rows[0].id;
    const any12 = (await rule("12 her ikisi", s12, null, 40)).rows[0].id;
    const own8 = (await rule("8 özel", s8, null, 25, c)).rows[0].id;
    const zeus12 = (await rule("Zeus 12", s12, null, 99, null, "zeus")).rows[0].id;

    await db.exec(`create role size_probe; grant usage on schema public to size_probe; grant select, insert, update, delete on all tables in schema public to size_probe;`);
    await db.exec(`set role size_probe`);
    await db.query(`select set_config('test.uid', $1, false)`, [CU]);
    const seesCosts = await db.query<{ n: number }>(`select count(*)::int n from figure_size_costs`);
    const seesSizes = await db.query<{ label: string }>(`select label from product_sizes order by width_in`);
    type Priced = { amount_due: string | null; price_rule_id: string | null; size_id: string | null };
    const order = (key: string, item: string, sizeId: string | null, finish: string | null, qty: number) =>
      db.query<Priced>(
        `insert into client_orders (workspace_id, client_id, dedupe_key, item_name, size_id, finish, quantity) values ($1,$2,$3,$4,$5,$6,$7) returning amount_due, price_rule_id, size_id`,
        [WS, c, key, item, sizeId, finish, qty],
      );
    const a = await order("SZ:1", "Athena", s12, "PAINTED", 2);
    const b = await order("SZ:2", "Athena", s12, "UNPAINTED", 1);
    const d = await order("SZ:3", "Athena", s8, "PAINTED", 1);
    const e = await order("SZ:4", "Zeus statue", s12, "PAINTED", 1);
    const f = await order("SZ:5", "Athena", null, null, 1);
    await db.exec(`reset role`);
    await db.exec(`select set_config('test.uid', '', false)`);

    expect(seesCosts.rows[0].n).toBe(0);
    expect(seesSizes.rows.map((r) => r.label)).toEqual(["8 inch / 20.3 cm", "12 inch / 30.5 cm"]);
    expect(a.rows[0]).toMatchObject({ price_rule_id: p12, size_id: s12 });
    expect(Number(a.rows[0].amount_due)).toBe(120);
    expect(b.rows[0].price_rule_id).toBe(any12);
    expect(d.rows[0].price_rule_id).toBe(own8);
    expect(e.rows[0].price_rule_id).toBe(zeus12);
    expect(f.rows[0]).toMatchObject({ price_rule_id: null, amount_due: null });
  });
  it("Müşteri başvuruları: anonim yalnızca fonksiyonla başvurur, tekrar engellenir, sahip karar verir; müşteri yalnızca kendi mağaza bilgisini günceller", async () => {
    // Başvuru, iş modeline uyan EN ESKİ mağazaya düşer (önceki testler figür mağazası açmış olabilir).
    await db.query(`insert into workspaces (name, business_type, sku_prefix) values ('Figür yeni', 'FIGURE_3D', 'MD')`);
    const FIG_WS = (await db.query<{ id: string }>(`select id from workspaces where business_type='FIGURE_3D' order by created_at limit 1`)).rows[0].id;
    await db.query(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'OWNER') on conflict do nothing`, [FIG_WS, USER]);
    const ED = "abababab-abab-abab-abab-abababababab";
    const CU = "cdcdcdcd-cdcd-cdcd-cdcd-cdcdcdcdcdcd";
    await db.query(`insert into auth.users (id, email) values ($1,'app-ed@example.com'),($2,'app-client@example.com')`, [ED, CU]);
    await db.query(`insert into workspace_members (workspace_id, user_id, role, modules) values ($1, $2, 'EDITOR', array['clients'])`, [FIG_WS, ED]);
    const cl = (await db.query<{ id: string }>(`insert into figure_clients (workspace_id, name) values ($1,'Portal Shop') returning id`, [FIG_WS])).rows[0].id;
    const other = (await db.query<{ id: string }>(`insert into figure_clients (workspace_id, name) values ($1,'Other Shop') returning id`, [FIG_WS])).rows[0].id;
    await db.query(`insert into client_users (client_id, user_id, workspace_id) values ($1,$2,$3)`, [cl, CU, FIG_WS]);

    // Migration mevcut sahipleri platform yöneticisi yapar; testte sahip migration'dan sonra eklendiği için elle.
    await db.query(`insert into platform_accounts (user_id, is_admin) values ($1, true) on conflict (user_id) do update set is_admin = true`, [USER]);
    await db.exec(`create role anon_probe; grant usage on schema public to anon_probe; grant select, insert, update, delete on all tables in schema public to anon_probe;
      grant execute on function submit_client_application(text,text,text,text,text,text,text,text,text,text) to anon_probe;
      grant execute on function create_first_shop(text,text,text) to anon_probe;
      grant execute on function portal_update_shop(uuid,text,text,text,text) to anon_probe;
      grant execute on function portal_complete_onboarding(uuid) to anon_probe;`);
    await db.exec(`set role anon_probe`);
    const as = (uid: string) => db.query(`select set_config('test.uid', $1, false)`, [uid]);
    await as("");
    const submit = (email: string, type = "FIGURE_3D", kind = "PRODUCTION_CLIENT") =>
      db.query<{ id: string }>(`select submit_client_application($3,$1,'Ayşe Y',$2,null,'MythicMinis','https://www.etsy.com/shop/MythicMinis',null,'11–50',null) id`, [type, email, kind]);
    const appId = (await submit(" Ayse@Example.com ")).rows[0].id;
    const wallApp = (await submit("wall@example.com", "WALLPAPER_POD")).rows[0].id;
    // aynı e-postayla ikinci bekleyen başvuru, doğrudan tablo yazma ve okuma yok
    await expect(submit("ayse@example.com")).rejects.toThrow(/BASVURU_TEKRAR/);
    // aynı kişi mağaza sahibi olarak ayrıca başvurabilir (mağazasız)
    const studioApp = (await submit("ayse@example.com", "FIGURE_3D", "STUDIO_USER")).rows[0].id;
    await expect(submit("x@example.com", "FIGURE_3D", "HACK")).rejects.toThrow(/BASVURU_TUR/);
    await expect(db.query(`insert into client_applications (workspace_id, contact_name, email, etsy_shop_name) values ($1,'X Y','x@example.com','Shop')`, [FIG_WS])).rejects.toThrow();
    const anonSees = await db.query<{ n: number }>(`select count(*)::int n from client_applications`);
    // ekip üyesi (Müşteriler modülü olsa da) başvuruları görmez, karar veremez
    await as(ED);
    const edSees = await db.query<{ n: number }>(`select count(*)::int n from client_applications`);
    // platform hesabı olmayan kullanıcı ilk mağazasını açamaz; eski create_workspace kapalı
    await expect(db.query(`select create_first_shop('Sneaky','FIGURE_3D','SN')`)).rejects.toThrow(/MAGAZA_IZIN_YOK/);
    await expect(db.query(`select create_workspace('Sneaky')`)).rejects.toThrow();
    const edUpd = await db.query(`update client_applications set status='APPROVED', reviewed_at=now() where id=$1`, [appId]);
    // müşteri portalı: yalnızca kendi kaydını, yalnızca izinli alanları günceller
    await as(CU);
    await db.query(`select portal_update_shop($1,'Ayşe','+90 555','MythicMinis','https://www.etsy.com/shop/MythicMinis')`, [cl]);
    await db.query(`select portal_complete_onboarding($1)`, [cl]);
    await expect(db.query(`select portal_update_shop($1,'x',null,'Hack',null)`, [other])).rejects.toThrow(/erişiminiz yok/);
    const directUpd = await db.query(`update figure_clients set name='Renamed' where id=$1`, [cl]);
    const clientSeesApps = await db.query<{ n: number }>(`select count(*)::int n from client_applications`);
    // sahip karar verir; mağazasız başvuruyu platform yöneticisi (mevcut sahipler) görür
    await as(USER);
    const ownerUpd = await db.query(`update client_applications set status='APPROVED', reviewed_at=now(), client_id=$2 where id=$1`, [appId, cl]);
    const ownerSeesStudio = await db.query<{ n: number }>(`select count(*)::int n from client_applications where id=$1`, [studioApp]);
    // platform yöneticisi mağazasız davet eder → davet edilen kendi mağazasını açar, sahibi olur, başkasınınkini görmez
    const NEWBIE = "efefefef-efef-efef-efef-efefefefefef";
    await db.exec(`reset role`);
    await db.query(`insert into auth.users (id, email) values ($1,'newbie@example.com')`, [NEWBIE]);
    await db.exec(`set role anon_probe`);
    await as(USER);
    await db.query(`insert into platform_accounts (user_id, email, invited_by) values ($1,'newbie@example.com',$2)`, [NEWBIE, USER]);
    await as(ED);
    await expect(db.query(`insert into platform_accounts (user_id) values ($1)`, [ED])).rejects.toThrow();
    await as(NEWBIE);
    const ownWs = (await db.query<{ id: string }>(`select create_first_shop('MythicMinis','FIGURE_3D','MM') id`)).rows[0].id;
    const newbieSees = await db.query<{ id: string }>(`select id from workspaces`);
    const newbieApps = await db.query<{ n: number }>(`select count(*)::int n from client_applications`);
    await db.exec(`reset role`);
    await db.exec(`select set_config('test.uid', '', false)`);

    expect(anonSees.rows[0].n).toBe(0);
    expect(edSees.rows[0].n).toBe(0); // yalnızca sahip görür
    expect(edUpd.affectedRows ?? 0).toBe(0);
    expect(clientSeesApps.rows[0].n).toBe(0);
    expect(directUpd.affectedRows ?? 0).toBe(0);
    expect(ownerUpd.affectedRows).toBe(1);
    expect(ownerSeesStudio.rows[0].n).toBe(1);
    expect(newbieSees.rows.map((r) => r.id)).toEqual([ownWs]);
    expect(newbieApps.rows[0].n).toBe(0);
    const studio = await db.query<{ workspace_id: string | null; kind: string }>(`select workspace_id, kind from client_applications where id=$1`, [studioApp]);
    expect(studio.rows[0]).toEqual({ workspace_id: null, kind: "STUDIO_USER" });
    const app = await db.query<{ email: string; workspace_id: string; status: string }>(`select email, workspace_id, status from client_applications where id=$1`, [appId]);
    expect(app.rows[0]).toEqual({ email: "ayse@example.com", workspace_id: FIG_WS, status: "APPROVED" });
    const wall = await db.query<{ workspace_id: string }>(`select workspace_id from client_applications where id=$1`, [wallApp]);
    expect(wall.rows[0].workspace_id).not.toBe(FIG_WS);
    const c = await db.query<{ name: string; etsy_shop_name: string; phone: string; onboarded_at: string | null }>(`select name, etsy_shop_name, phone, onboarded_at from figure_clients where id=$1`, [cl]);
    expect(c.rows[0]).toMatchObject({ name: "Portal Shop", etsy_shop_name: "MythicMinis", phone: "+90 555" });
    expect(c.rows[0].onboarded_at).not.toBeNull();
    const o = await db.query<{ etsy_shop_name: string | null }>(`select etsy_shop_name from figure_clients where id=$1`, [other]);
    expect(o.rows[0].etsy_shop_name).toBeNull();
    // karar verilmiş başvuruda tarih zorunlu
    await expect(db.query(`update client_applications set status='REJECTED', reviewed_at=null where id=$1`, [wallApp])).rejects.toThrow();
  });

  it("3D malzemeler: ekip yazar, müşteri göremez, kullanılan malzeme silinemez, başka mağazanın malzemesi bağlanamaz", async () => {
    const CU = "f0f0f0f0-f0f0-f0f0-f0f0-f0f0f0f0f0f0";
    await db.query(`insert into auth.users (id, email) values ($1,'mat-client@example.com')`, [CU]);
    const c = (await db.query<{ id: string }>(`insert into figure_clients (workspace_id, name) values ($1,'Mat Client') returning id`, [WS])).rows[0].id;
    await db.query(`insert into client_users (client_id, user_id, workspace_id) values ($1,$2,$3)`, [c, CU, WS]);
    const size = (await db.query<{ id: string }>(`insert into product_sizes (workspace_id, kind, label, width_in, height_in) values ($1,'FIGURE_HEIGHT','6 inch mat',6,6) returning id`, [WS])).rows[0].id;
    await expect(db.query(`insert into figure_materials (workspace_id, name, unit, pack_size) values ($1,'Bad','ml',0)`, [WS])).rejects.toThrow();
    await expect(db.query(`insert into figure_materials (workspace_id, name, unit) values ($1,'Bad unit','kg')`, [WS])).rejects.toThrow();
    const m = (await db.query<{ id: string }>(`insert into figure_materials (workspace_id, name, category, unit, pack_size, pack_price) values ($1,'Grey resin','RESIN','ml',1000,30) returning id`, [WS])).rows[0].id;
    await db.query(`insert into figure_size_material_usage (workspace_id, size_id, finish, material_id, quantity) values ($1,$2,'PAINTED',$3,120)`, [WS, size, m]);
    await expect(db.query(`insert into figure_size_material_usage (workspace_id, size_id, finish, material_id, quantity) values ($1,$2,'UNPAINTED',$3,0)`, [WS, size, m])).rejects.toThrow();
    const ws2 = (await db.query<{ id: string }>(`insert into workspaces (name) values ('Mat WS2') returning id`)).rows[0].id;
    const m2 = (await db.query<{ id: string }>(`insert into figure_materials (workspace_id, name, unit) values ($1,'Other resin','ml') returning id`, [ws2])).rows[0].id;
    await expect(db.query(`insert into figure_size_material_usage (workspace_id, size_id, finish, material_id, quantity) values ($1,$2,'UNPAINTED',$3,1)`, [WS, size, m2])).rejects.toThrow();
    await expect(db.query(`delete from figure_materials where id = $1`, [m])).rejects.toThrow();

    await db.exec(`create role mat_probe; grant usage on schema public to mat_probe; grant select, insert, update, delete on all tables in schema public to mat_probe;`);
    await db.exec(`set role mat_probe`);
    await db.query(`select set_config('test.uid', $1, false)`, [CU]);
    const clientSeesMaterials = await db.query<{ n: number }>(`select count(*)::int n from figure_materials`);
    const clientSeesUsage = await db.query<{ n: number }>(`select count(*)::int n from figure_size_material_usage`);
    const clientInsert = await db.query(`insert into figure_materials (workspace_id, name, unit) values ($1,'Client mat','ml')`, [WS]).then(() => "ok", () => "denied");
    await db.query(`select set_config('test.uid', $1, false)`, [USER]);
    const ownerSees = await db.query<{ n: number }>(`select count(*)::int n from figure_materials`);
    await db.exec(`reset role`);
    await db.exec(`select set_config('test.uid', '', false)`);

    expect(clientSeesMaterials.rows[0].n).toBe(0);
    expect(clientSeesUsage.rows[0].n).toBe(0);
    expect(clientInsert).toBe("denied");
    // USER bu noktada platform yöneticisi: Mat WS2'nin malzemesini de görür (tam erişim kararı).
    expect(ownerSees.rows[0].n).toBe(2);
  });

  it("Platform yöneticisi: tüm mağazalarda sahip yetkisi; yönetici olmayan sahip yalnızca kendi mağazasını görür", async () => {
    const OTHER = "a1a1a1a1-a1a1-a1a1-a1a1-a1a1a1a1a1a1";
    await db.query(`insert into auth.users (id, email) values ($1,'tenant@example.com')`, [OTHER]);
    const tws = (await db.query<{ id: string }>(`insert into workspaces (name) values ('Tenant Shop') returning id`)).rows[0].id;
    await db.query(`insert into workspace_members values ($1,$2,'OWNER')`, [tws, OTHER]);
    await db.query(`insert into products (workspace_id, sku, name, product_type, repeat_type) values ($1,'TS-0001','Tenant product','SEAMLESS_WALLPAPER','STRAIGHT')`, [tws]);
    await db.query(`insert into platform_accounts (user_id, is_admin) values ($1, true) on conflict (user_id) do update set is_admin = true`, [USER]);

    await db.exec(`create role pa_probe; grant usage on schema public to pa_probe; grant select, insert, update, delete on all tables in schema public to pa_probe;`);
    await db.exec(`set role pa_probe`);
    const as = (uid: string) => db.query(`select set_config('test.uid', $1, false)`, [uid]);
    const count = async (sql: string, params: unknown[] = []) => (await db.query<{ n: number }>(sql, params)).rows[0].n;

    await as(USER);
    const adminSeesTenant = await count(`select count(*)::int n from products where workspace_id = $1`, [tws]);
    const adminSeesShop = await count(`select count(*)::int n from workspaces where id = $1`, [tws]);
    const adminSeesOwner = await count(`select count(*)::int n from users where id = $1`, [OTHER]);
    const adminWrites = await db.query(`update products set name = 'Fixed by support' where workspace_id = $1`, [tws]).then((r) => r.affectedRows ?? 0);
    await as(OTHER);
    const tenantSeesAdminShop = await count(`select count(*)::int n from workspaces where id = $1`, [WS]);
    const tenantSeesOwn = await count(`select count(*)::int n from products where workspace_id = $1`, [tws]);
    await db.exec(`reset role`);

    // Yönetici yetkisi kaldırılınca erişim de kalkar
    await db.query(`update platform_accounts set is_admin = false where user_id = $1`, [USER]);
    await db.exec(`set role pa_probe`);
    await as(USER);
    const exAdminSeesTenant = await count(`select count(*)::int n from products where workspace_id = $1`, [tws]);
    await db.exec(`reset role`);
    await db.query(`update platform_accounts set is_admin = true where user_id = $1`, [USER]);
    await db.exec(`select set_config('test.uid', '', false)`);

    expect(adminSeesTenant).toBe(1);
    expect(adminSeesShop).toBe(1);
    expect(adminSeesOwner).toBe(1);
    expect(adminWrites).toBe(1);
    expect(tenantSeesAdminShop).toBe(0);
    expect(tenantSeesOwn).toBe(1);
    expect(exAdminSeesTenant).toBe(0);
  });

  it("Platform varsayılanları: herkes okur, yalnızca platform yöneticisi yazar; ücret tablosu kapsamı ALL", async () => {
    await expect(db.query(`insert into platform_defaults (key, scope, value) values ('FEE_SCHEDULE','WALLPAPER_POD','{}')`)).rejects.toThrow();
    await expect(db.query(`insert into platform_defaults (key, scope, value) values ('LISTING_PROMPT','ALL','{}')`)).rejects.toThrow();
    await expect(db.query(`insert into platform_defaults (key, scope, value) values ('LISTING_PROMPT','FIGURE_3D','"x"')`)).rejects.toThrow();
    const OTHER = "a1a1a1a1-a1a1-a1a1-a1a1-a1a1a1a1a1a1"; // önceki testteki yönetici olmayan mağaza sahibi
    await db.exec(`create role pd_probe; grant usage on schema public to pd_probe; grant select, insert, update, delete on all tables in schema public to pd_probe;`);
    await db.exec(`set role pd_probe`);
    await db.query(`select set_config('test.uid', $1, false)`, [USER]);
    const adminWrite = await db
      .query(`insert into platform_defaults (key, scope, value, updated_by) values ('LISTING_PROMPT','WALLPAPER_POD','{"instructions":"Platform tone of voice for all shops."}','admin')`)
      .then(() => "ok", (e) => String(e));
    await db.query(`select set_config('test.uid', $1, false)`, [OTHER]);
    const tenantReads = (await db.query<{ n: number }>(`select count(*)::int n from platform_defaults`)).rows[0].n;
    const tenantWrite = await db.query(`update platform_defaults set value = '{"instructions":"hijacked by tenant shop owner"}'`).then((r) => r.affectedRows ?? 0);
    const tenantInsert = await db.query(`insert into platform_defaults (key, scope, value) values ('FEE_SCHEDULE','ALL','{}')`).then(() => "ok", () => "denied");
    await db.query(`select set_config('test.uid', '', false)`);
    const anonReads = (await db.query<{ n: number }>(`select count(*)::int n from platform_defaults`)).rows[0].n;
    await db.exec(`reset role`);

    expect(adminWrite).toBe("ok");
    expect(tenantReads).toBe(1);
    expect(tenantWrite).toBe(0);
    expect(tenantInsert).toBe("denied");
    expect(anonReads).toBe(0);
  });

  it("Satış kanalları: her mağaza Etsy kanalıyla başlar; tek Shopify, teyitsiz yayın ve başka mağaza kaydı reddedilir", async () => {
    const own = await db.query<{ kind: string }>(`select kind from sales_channels where workspace_id = $1`, [WS]);
    expect(own.rows.map((r) => r.kind)).toEqual(["ETSY"]);
    const ch = async (ws: string, kind: string, name: string) =>
      (await db.query<{ id: string }>(`insert into sales_channels (workspace_id, kind, name) values ($1,$2,$3) returning id`, [ws, kind, name])).rows[0].id;
    const shopify = await ch(WS, "SHOPIFY", "Shopify");
    await expect(ch(WS, "SHOPIFY", "İkinci Shopify")).rejects.toThrow();
    await ch(WS, "OTHER", "eBay");
    await ch(WS, "OTHER", "Amazon");

    const pid = await product();
    const link = (state: string, extra: Record<string, string | null> = {}, channel = shopify) =>
      db.query(`insert into channel_listings (workspace_id, product_id, channel_id, state, external_id, external_url, confirmed_by) values ($1,$2,$3,$4,$5,$6,$7)`, [
        WS, pid, channel, state, extra.id ?? null, extra.url ?? null, extra.by ?? null,
      ]);
    await expect(link("LIVE", { url: "https://x.example/p" })).rejects.toThrow(/channel_listing_live_confirmed/);
    await expect(link("SENT_DRAFT")).rejects.toThrow(/channel_listing_sent_has_id/);
    await link("LIVE", { url: "https://x.example/p", by: "Enes" });
    await expect(link("PREPARING")).rejects.toThrow();

    const OTHER_WS = "c4c4c4c4-c4c4-c4c4-c4c4-c4c4c4c4c4c4";
    await db.query(`insert into workspaces (id, name) values ($1, 'Diğer mağaza')`, [OTHER_WS]);
    const foreign = await ch(OTHER_WS, "SHOPIFY", "Shopify");
    await expect(link("PREPARING", {}, foreign)).rejects.toThrow();
  });

  it("Serbest ürün: GENERAL tipi, en fazla 3 seçenek, aynı birleşim bir kez, mağaza dışı erişim yok", async () => {
    await expect(db.query(`insert into product_categories (workspace_id, name, name_en, option_names) values ($1,'Dört','Four','{a,b,c,d}')`, [WS])).rejects.toThrow();
    const cat = (await db.query<{ id: string }>(`insert into product_categories (workspace_id, name, name_en, option_names) values ($1,'Kupa','Mug','{Size}') returning id`, [WS])).rows[0].id;
    const pid = await product("GENERAL", null);
    await db.query(`insert into general_specs (workspace_id, product_id, category_id) values ($1,$2,$3)`, [WS, pid, cat]);
    const variant = () => db.query(`insert into general_variants (workspace_id, product_id, option1) values ($1,$2,'11 oz')`, [WS, pid]);
    await variant();
    await expect(variant()).rejects.toThrow();
    expect((await db.query<{ unit_cost: string | null }>(`select unit_cost from general_variants where product_id = $1`, [pid])).rows[0].unit_cost).toBeNull();
    await expect(db.query(`delete from product_categories where id = $1`, [cat])).rejects.toThrow();

    await db.exec(`create role ch_probe; grant usage on schema public to ch_probe; grant select, insert, update, delete on all tables in schema public to ch_probe;`);
    const counts = async (uid: string) => {
      await db.exec(`set role ch_probe`);
      await db.query(`select set_config('test.uid', $1, false)`, [uid]);
      const out: number[] = [];
      for (const t of ["product_categories", "general_specs", "general_variants", "sales_channels", "channel_listings"])
        out.push((await db.query<{ n: number }>(`select count(*)::int n from ${t} where workspace_id = '${WS}'`)).rows[0].n);
      const write = await db.query(`insert into product_categories (workspace_id, name, name_en) values ('${WS}','Sızma','Leak')`).then(() => "ok", () => "denied");
      await db.exec(`reset role`);
      return { out, write };
    };
    const stranger = await counts("99999999-9999-9999-9999-999999999999");
    expect(stranger.out).toEqual([0, 0, 0, 0, 0]);
    expect(stranger.write).toBe("denied");
    const owner = await counts(USER);
    expect(owner.out.every((n) => n > 0)).toBe(true);
    expect(owner.write).toBe("ok");
  });
});
