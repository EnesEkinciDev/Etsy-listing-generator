-- Vesper Fern Studio OS — çoklu mağaza + 3D figür ürün hattı
-- Bu dosya canlı Supabase'de 20261205000001_research_production.sql'den SONRA bir kez çalıştırılmalıdır.
--
-- Model: her Etsy mağazası ayrı bir workspace'tir. RLS, veri ayrımını zaten workspace
-- düzeyinde sağlar; mağazalar arası geçiş, kullanıcının üye olduğu workspace'ler arasında yapılır.

-- ───────────────────────────── Mağaza (workspace) nitelikleri ─────────────────────────────
alter table workspaces add column if not exists business_type text not null default 'WALLPAPER_POD';
alter table workspaces drop constraint if exists workspaces_business_type_check;
alter table workspaces add constraint workspaces_business_type_check check (business_type in ('WALLPAPER_POD','FIGURE_3D'));
alter table workspaces add column if not exists sku_prefix text not null default 'VF';
alter table workspaces drop constraint if exists workspaces_sku_prefix_check;
alter table workspaces add constraint workspaces_sku_prefix_check check (sku_prefix ~ '^[A-Z]{2,4}$');

-- SKU ön eki mağazaya göre (VF-0001, MD-0002 ...). Sıra numarası tüm mağazalarda ortaktır.
create or replace function next_product_sku(ws uuid) returns text
language plpgsql security definer set search_path = public as $$
declare prefix text;
begin
  if not can_write_workspace(ws) then raise exception 'yetkisiz'; end if;
  select sku_prefix into prefix from workspaces where id = ws;
  return coalesce(prefix, 'VF') || '-' || lpad(nextval('product_sku_seq')::text, 4, '0');
end $$;

-- Yeni mağaza: yalnızca en az bir workspace'in sahibi olan kullanıcı ekleyebilir.
create or replace function create_shop(p_name text, p_business_type text, p_sku_prefix text) returns uuid
language plpgsql security definer set search_path = public as $$
declare ws uuid;
begin
  if auth.uid() is null then raise exception 'oturum gerekli'; end if;
  if not exists (select 1 from workspace_members where user_id = auth.uid() and role = 'OWNER') then
    raise exception 'yalnızca mağaza sahipleri yeni mağaza ekleyebilir';
  end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'mağaza adı gerekli'; end if;
  insert into workspaces (name, business_type, sku_prefix) values (trim(p_name), p_business_type, p_sku_prefix) returning id into ws;
  insert into workspace_members (workspace_id, user_id, role) values (ws, auth.uid(), 'OWNER');
  return ws;
end $$;
revoke all on function create_shop(text, text, text) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'grant execute on function create_shop(text, text, text) to authenticated';
  end if;
end $$;

-- ───────────────────────────── Figür ürün tipleri ─────────────────────────────
-- Not: yeni enum değerleri bu dosyada KULLANILMAZ (aynı işlemde kullanılamazlar).
alter type product_type add value if not exists 'FIGURE';
alter type product_type add value if not exists 'FIGURE_SET';
alter type product_type add value if not exists 'CUSTOM_FIGURE';
alter type size_kind add value if not exists 'FIGURE_HEIGHT';

-- Figür kimliği: tasarım kaynağı, lisans, fikri mülkiyet ve Etsy uygunluğu
create table if not exists figure_specs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  product_id uuid not null unique references products(id) on delete cascade,
  character_name text,
  franchise text,
  shop_section text,
  design_origin text not null default 'UNKNOWN'
    check (design_origin in ('SELLER_ORIGINAL','LICENSED_STL','CUSTOMER_PROVIDED','COMMISSIONED','UNKNOWN')),
  designer_name text,
  license_name text,
  license_url text,
  license_verification verification_status not null default 'UNVERIFIED',
  license_verified_at timestamptz,
  ip_category text not null default 'UNKNOWN'
    check (ip_category in ('ORIGINAL_CHARACTER','PUBLIC_DOMAIN','THIRD_PARTY_IP','LICENSED_IP','UNKNOWN')),
  ip_holder text,
  photo_kind text not null default 'NONE' check (photo_kind in ('REAL_PHOTO','RENDER_ONLY','NONE')),
  mature_content boolean not null default false,
  requires_assembly boolean,
  part_count integer check (part_count > 0),
  finishes text[] not null default '{UNPAINTED,PAINTED}',
  risk_acknowledged_at timestamptz,
  risk_acknowledged_by text,
  risk_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- "Lisans doğrulandı" demek için tarih + kaynak zorunlu
  constraint figure_license_verified_requires_source
    check (license_verification <> 'VERIFIED' or (license_verified_at is not null and license_url is not null)),
  constraint figure_finishes_valid check (finishes <@ array['UNPAINTED','PAINTED']::text[] and cardinality(finishes) > 0)
);
create trigger figure_specs_updated before update on figure_specs for each row execute function set_updated_at();

-- Figür varyasyonu: ölçü × bitiş (boyalı/boyasız), girdi bazlı maliyet. Boş girdi = bilinmiyor (0 değil).
create table if not exists figure_variants (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  size_id uuid not null references product_sizes(id),
  finish text not null check (finish in ('UNPAINTED','PAINTED')),
  print_material text check (print_material in ('RESIN','PLA','MIXED')),
  material_qty numeric(10,2) check (material_qty >= 0),
  print_hours numeric(8,2) check (print_hours >= 0),
  prep_hours numeric(8,2) check (prep_hours >= 0),
  paint_hours numeric(8,2) check (paint_hours >= 0),
  extra_cost numeric(10,2) check (extra_cost >= 0),
  packaging_cost numeric(10,2) check (packaging_cost >= 0),
  shipping_cost numeric(10,2) check (shipping_cost >= 0),
  shipping_charged numeric(10,2) check (shipping_charged >= 0),
  price numeric(10,2) check (price >= 0),
  currency text not null default 'USD',
  cost_source text,
  cost_verified_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, size_id, finish),
  -- Boyasız varyasyonda boyama süresi olmaz
  constraint figure_unpainted_no_paint check (finish <> 'UNPAINTED' or paint_hours is null or paint_hours = 0)
);
create index if not exists figure_variants_product_idx on figure_variants (product_id);
create trigger figure_variants_updated before update on figure_variants for each row execute function set_updated_at();

alter table figure_specs enable row level security;
create policy figure_specs_select on figure_specs for select using (is_workspace_member(workspace_id));
create policy figure_specs_insert on figure_specs for insert with check (can_write_workspace(workspace_id));
create policy figure_specs_update on figure_specs for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy figure_specs_delete on figure_specs for delete using (can_write_workspace(workspace_id));

alter table figure_variants enable row level security;
create policy figure_variants_select on figure_variants for select using (is_workspace_member(workspace_id));
create policy figure_variants_insert on figure_variants for insert with check (can_write_workspace(workspace_id));
create policy figure_variants_update on figure_variants for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy figure_variants_delete on figure_variants for delete using (can_write_workspace(workspace_id));
