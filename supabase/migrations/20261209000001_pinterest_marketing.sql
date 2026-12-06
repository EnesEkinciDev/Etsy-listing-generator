-- Vesper Fern Studio OS — Faz 6: Pinterest Marketing Studio
-- Bu dosya canlı Supabase'de SQL Editor'den (veya MCP ile) bir kez çalıştırılmalıdır.
-- Dokunduğu tablolar: mockup_assets (format kısıtı), pinterest_content,
-- yeni pinterest_boards ve pinterest_pin_metrics.

-- 2:3 dikey Pinterest kompozisyonu (1000×1500): 4:3 export'tan kırpılmaz, odadan ayrıca render edilir
alter table mockup_assets drop constraint if exists mockup_assets_format_check;
alter table mockup_assets add constraint mockup_assets_format_check check (format in ('LANDSCAPE_4_3','SQUARE_1_1','PORTRAIT_2_3'));

-- Mağazanın kendi Pinterest panoları (elle girilir; API bağlı değil)
create table if not exists pinterest_boards (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  description text check (description is null or char_length(description) <= 500),
  topics text[] not null default '{}',
  external_board_id text,
  created_at timestamptz not null default now(),
  unique (workspace_id, name)
);

-- İçerik paketi alanları ve yaşam döngüsü
alter table pinterest_content add column if not exists design_version integer;
alter table pinterest_content add column if not exists listing_version_id uuid references listing_versions(id) on delete set null;
alter table pinterest_content add column if not exists board_id uuid references pinterest_boards(id) on delete set null;
alter table pinterest_content add column if not exists image_sha256 text;
alter table pinterest_content add column if not exists fingerprint text;
alter table pinterest_content add column if not exists validation_report jsonb not null default '{}';
alter table pinterest_content add column if not exists notes text;
alter table pinterest_content add column if not exists approved_at timestamptz;
alter table pinterest_content add column if not exists approved_by uuid references users(id);
alter table pinterest_content add column if not exists scheduled_by uuid references users(id);
alter table pinterest_content add column if not exists published_by uuid references users(id);
alter table pinterest_content add column if not exists external_pin_url text;
alter table pinterest_content add column if not exists publish_method text;
alter table pinterest_content add column if not exists handoff_at timestamptz;
alter table pinterest_content add column if not exists last_error text;
alter table pinterest_content add column if not exists updated_at timestamptz not null default now();

drop trigger if exists pinterest_content_updated on pinterest_content;
create trigger pinterest_content_updated before update on pinterest_content for each row execute function set_updated_at();
create index if not exists pinterest_content_product_idx on pinterest_content (workspace_id, product_id, created_at desc);
create index if not exists pinterest_content_schedule_idx on pinterest_content (workspace_id, scheduled_for);

alter table pinterest_content drop constraint if exists pinterest_content_type_check;
alter table pinterest_content add constraint pinterest_content_type_check check (content_type in
  ('PRODUCT_SHOWCASE','ROOM_INSPIRATION','INTERIOR_IDEAS','COLOR_PALETTE','COLLECTION_SHOWCASE','SEASONAL','STYLING_GUIDE'));
-- Pinterest sınırları: başlık 100, açıklama 800 (önerilen ≤500), alt text 500
alter table pinterest_content drop constraint if exists pinterest_content_lengths_check;
alter table pinterest_content add constraint pinterest_content_lengths_check check (
  char_length(title) between 1 and 100
  and char_length(description) between 1 and 800
  and (alt_text is null or char_length(alt_text) <= 500));
alter table pinterest_content drop constraint if exists pinterest_content_url_check;
alter table pinterest_content add constraint pinterest_content_url_check check (destination_url is null or destination_url like 'https://%');
alter table pinterest_content drop constraint if exists pinterest_content_method_check;
alter table pinterest_content add constraint pinterest_content_method_check check (publish_method is null or publish_method in ('MANUAL','MAKE_WEBHOOK','PINTEREST_API'));
-- Onaylı/zamanlanmış/yayınlanmış içerik: onay kaydı, görsel ve hedef bağlantı zorunlu
alter table pinterest_content drop constraint if exists pinterest_content_approved_check;
alter table pinterest_content add constraint pinterest_content_approved_check check (
  status not in ('APPROVED','SCHEDULED','PUBLISHED')
  or (approved_at is not null and mockup_asset_id is not null and destination_url is not null));
alter table pinterest_content drop constraint if exists pinterest_content_scheduled_check;
alter table pinterest_content add constraint pinterest_content_scheduled_check check (status <> 'SCHEDULED' or scheduled_for is not null);
-- Yayın kullanıcı işlemidir: sistem kendi başına "yayınlandı" diyemez
alter table pinterest_content drop constraint if exists pinterest_content_published_check;
alter table pinterest_content add constraint pinterest_content_published_check check (
  status <> 'PUBLISHED' or (published_at is not null and published_by is not null and publish_method is not null));

-- Pin performansı (CSV / elle / ileride API). Eksik metrik NULL kalır, 0 yazılmaz.
create table if not exists pinterest_pin_metrics (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  content_id uuid not null references pinterest_content(id) on delete cascade,
  period_start date not null,
  period_end date not null,
  impressions integer check (impressions is null or impressions >= 0),
  saves integer check (saves is null or saves >= 0),
  pin_clicks integer check (pin_clicks is null or pin_clicks >= 0),
  outbound_clicks integer check (outbound_clicks is null or outbound_clicks >= 0),
  source text not null check (source in ('MANUAL','CSV','PINTEREST_API')),
  origin data_origin not null default 'REAL',
  collected_at timestamptz not null default now(),
  check (period_end >= period_start),
  unique (content_id, period_start, period_end)
);
create index if not exists pinterest_pin_metrics_content_idx on pinterest_pin_metrics (workspace_id, content_id, period_end desc);

alter table pinterest_boards enable row level security;
drop policy if exists pinterest_boards_select on pinterest_boards;
drop policy if exists pinterest_boards_insert on pinterest_boards;
drop policy if exists pinterest_boards_update on pinterest_boards;
drop policy if exists pinterest_boards_delete on pinterest_boards;
create policy pinterest_boards_select on pinterest_boards for select using (is_workspace_member(workspace_id));
create policy pinterest_boards_insert on pinterest_boards for insert with check (can_write_workspace(workspace_id));
create policy pinterest_boards_update on pinterest_boards for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy pinterest_boards_delete on pinterest_boards for delete using (can_write_workspace(workspace_id));

alter table pinterest_pin_metrics enable row level security;
drop policy if exists pinterest_pin_metrics_select on pinterest_pin_metrics;
drop policy if exists pinterest_pin_metrics_insert on pinterest_pin_metrics;
drop policy if exists pinterest_pin_metrics_update on pinterest_pin_metrics;
drop policy if exists pinterest_pin_metrics_delete on pinterest_pin_metrics;
create policy pinterest_pin_metrics_select on pinterest_pin_metrics for select using (is_workspace_member(workspace_id));
create policy pinterest_pin_metrics_insert on pinterest_pin_metrics for insert with check (can_write_workspace(workspace_id));
create policy pinterest_pin_metrics_update on pinterest_pin_metrics for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy pinterest_pin_metrics_delete on pinterest_pin_metrics for delete using (can_write_workspace(workspace_id));
