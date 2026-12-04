-- Vesper Fern Studio OS — Faz 4: mockup motoru
-- Bu dosya canlı Supabase'de SQL Editor'den (veya MCP ile) bir kez çalıştırılmalıdır.
-- Yalnızca mockup_templates / mockup_jobs / mockup_assets tablolarına dokunur.

-- Oda şablonu: oda görselinin kimliği, duvar geometrisi ve maskeler (oda koordinatında)
alter table mockup_templates add column if not exists name text;
alter table mockup_templates add column if not exists room_image_sha256 text;
alter table mockup_templates add column if not exists room_width_px integer;
alter table mockup_templates add column if not exists room_height_px integer;
alter table mockup_templates add column if not exists room_source text not null default 'AI_GENERATED';
alter table mockup_templates add column if not exists wall_polygon jsonb;
alter table mockup_templates add column if not exists occlusion_polygons jsonb not null default '[]';
alter table mockup_templates add column if not exists wall_dims_approximate boolean not null default true;
alter table mockup_templates add column if not exists notes text;
alter table mockup_templates add column if not exists updated_at timestamptz not null default now();
alter table mockup_templates drop constraint if exists mockup_templates_room_source_check;
alter table mockup_templates add constraint mockup_templates_room_source_check
  check (room_source in ('AI_GENERATED','REAL_PHOTO','LICENSED_STOCK'));
-- AI bayrağı kaynakla tutarlı olmalı: AI odası gerçek fotoğraf gibi işaretlenemez
alter table mockup_templates drop constraint if exists mockup_templates_ai_flag_check;
alter table mockup_templates add constraint mockup_templates_ai_flag_check
  check (room_image_is_ai_generated = (room_source = 'AI_GENERATED'));
alter table mockup_templates drop constraint if exists mockup_templates_wall_dims_check;
alter table mockup_templates add constraint mockup_templates_wall_dims_check
  check ((wall_width_in is null or wall_width_in > 0) and (wall_height_in is null or wall_height_in > 0));

-- Şablon silinince geçmiş işler ve mockup'lar korunur (şablon anlık görüntüsü params'ta)
alter table mockup_jobs drop constraint if exists mockup_jobs_template_id_fkey;
alter table mockup_jobs add constraint mockup_jobs_template_id_fkey
  foreign key (template_id) references mockup_templates(id) on delete set null;
create index if not exists mockup_jobs_product_idx on mockup_jobs (workspace_id, product_id, created_at desc);

-- Mockup çıktısı: format, dosya hash'i, kaynak hash'i, AI oda işareti, QC özeti
alter table mockup_assets add column if not exists template_id uuid references mockup_templates(id) on delete set null;
alter table mockup_assets add column if not exists format text not null default 'LANDSCAPE_4_3';
alter table mockup_assets add column if not exists sha256 text;
alter table mockup_assets add column if not exists bytes integer;
alter table mockup_assets add column if not exists source_sha256 text;
alter table mockup_assets add column if not exists ai_room boolean not null default true;
alter table mockup_assets add column if not exists qc_summary jsonb not null default '{}';
alter table mockup_assets drop constraint if exists mockup_assets_format_check;
alter table mockup_assets add constraint mockup_assets_format_check check (format in ('LANDSCAPE_4_3','SQUARE_1_1'));
alter table mockup_assets drop constraint if exists mockup_assets_role_check;
alter table mockup_assets add constraint mockup_assets_role_check
  check (role in ('HERO','WIDE','SECONDARY','CLOSE_UP','PINTEREST'));
-- Onaylı mockup kaynak hash'i olmadan var olamaz (kaynak izlenebilirliği)
alter table mockup_assets drop constraint if exists mockup_assets_approved_requires_source;
alter table mockup_assets add constraint mockup_assets_approved_requires_source
  check (status <> 'APPROVED' or (source_sha256 is not null and sha256 is not null));
create index if not exists mockup_assets_product_idx on mockup_assets (workspace_id, product_id, created_at desc);
create index if not exists qc_results_mockup_idx on quality_control_results (mockup_asset_id) where mockup_asset_id is not null;
