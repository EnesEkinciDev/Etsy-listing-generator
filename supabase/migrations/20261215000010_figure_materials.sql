-- Vesper Fern Studio OS — 3D malzeme listesi ve boy başına malzeme kullanımı
-- Canlı Supabase'de 20261214000001_figure_sizes_and_client_orders.sql'den sonra bir kez çalıştırılmalıdır.
--
-- figure_materials: reçine, PLA, boya, astar, sarf... Paket boyutu + paket fiyatı girilir;
--   birim fiyat (ör. $/ml) uygulamada hesaplanır. Boş fiyat = bilinmiyor (0 değil).
-- figure_size_material_usage: bir boy × bitiş için hangi malzemeden ne kadar kullanıldığı.
--   Kullanım girilmişse boyun "Malzeme" maliyeti bunlardan hesaplanır; yoksa elle girilen tutar geçerli.
-- Müşteriler bu tabloları göremez (yalnızca ekip üyeleri).

create table if not exists figure_materials (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null check (length(trim(name)) >= 2),
  category text not null default 'OTHER' check (category in ('RESIN','FILAMENT','PAINT','PRIMER','CONSUMABLE','HARDWARE','PACKAGING','OTHER')),
  unit text not null check (unit in ('ml','g','pcs')),
  pack_size numeric(12,3) check (pack_size > 0),
  pack_price numeric(12,2) check (pack_price >= 0),
  currency text not null default 'USD',
  supplier text,
  note text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, name)
);
drop trigger if exists figure_materials_updated on figure_materials;
create trigger figure_materials_updated before update on figure_materials for each row execute function set_updated_at();

create or replace function figure_material_workspace(m uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select workspace_id from figure_materials where id = m;
$$;

create table if not exists figure_size_material_usage (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  size_id uuid not null references product_sizes(id) on delete cascade,
  finish text not null check (finish in ('UNPAINTED','PAINTED')),
  material_id uuid not null references figure_materials(id) on delete restrict,
  quantity numeric(12,3) not null check (quantity > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (size_id, finish, material_id),
  check (workspace_id = size_workspace(size_id)),
  check (workspace_id = figure_material_workspace(material_id))
);
create index if not exists figure_size_material_usage_size_idx on figure_size_material_usage (size_id, finish);
drop trigger if exists figure_size_material_usage_updated on figure_size_material_usage;
create trigger figure_size_material_usage_updated before update on figure_size_material_usage for each row execute function set_updated_at();

alter table figure_materials enable row level security;
drop policy if exists figure_materials_select on figure_materials;
drop policy if exists figure_materials_insert on figure_materials;
drop policy if exists figure_materials_update on figure_materials;
drop policy if exists figure_materials_delete on figure_materials;
create policy figure_materials_select on figure_materials for select using (is_workspace_member(workspace_id));
create policy figure_materials_insert on figure_materials for insert with check (can_write_workspace(workspace_id));
create policy figure_materials_update on figure_materials for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy figure_materials_delete on figure_materials for delete using (can_write_workspace(workspace_id));

alter table figure_size_material_usage enable row level security;
drop policy if exists figure_size_material_usage_select on figure_size_material_usage;
drop policy if exists figure_size_material_usage_insert on figure_size_material_usage;
drop policy if exists figure_size_material_usage_update on figure_size_material_usage;
drop policy if exists figure_size_material_usage_delete on figure_size_material_usage;
create policy figure_size_material_usage_select on figure_size_material_usage for select using (is_workspace_member(workspace_id));
create policy figure_size_material_usage_insert on figure_size_material_usage for insert with check (can_write_workspace(workspace_id));
create policy figure_size_material_usage_update on figure_size_material_usage for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy figure_size_material_usage_delete on figure_size_material_usage for delete using (can_write_workspace(workspace_id));
