-- Vesper Fern Studio OS — başlangıç şeması (Faz 1)
-- Kurallar:
--  * Tarihsel metrikler üzerine yazılmaz; zaman serisi olarak saklanır (snapshot tabloları).
--  * Gerçek / demo / import edilmiş veri `data_origin` ile ayrılır.
--  * Tahmini ve gerçek değerler `is_estimate` ile ayrılır.
--  * Doğrulanmamış üretim bilgisi `verification_status` taşır.
--  * Tasarım versiyonu → artwork → mockup → listing → üretim dosyası ilişkisi korunur.

-- gen_random_uuid() Postgres 13+ ile yerleşik; ek extension gerekmez.

-- ───────────────────────────── Enum tipleri ─────────────────────────────
create type product_type as enum (
  'SEAMLESS_WALLPAPER','WALLPAPER_MURAL','HALF_WALL','TWO_SECTION',
  'BORDER_INTEGRATED','ENGINEERED_VERTICAL','STRIPE','SAMPLE'
);
create type repeat_type as enum ('STRAIGHT','HALF_DROP','BRICK','ENGINEERED','NONE');
create type lifecycle_status as enum (
  'DISCOVERED','RESEARCHED','VALIDATED','DESIGN_PENDING','DESIGN_GENERATED','DESIGN_APPROVED',
  'PRINT_QC_PENDING','MOCKUP_PENDING','MOCKUP_APPROVED','LISTING_GENERATED','PRICING_VALIDATED',
  'READY_TO_PUBLISH','PUBLISHED','TESTING','OPTIMIZING','WINNER','SCALING','ARCHIVED'
);
create type file_stage as enum ('ORIGINAL','WORKING','UPSCALED','PRINT_CANDIDATE','PRINT_APPROVED','ARCHIVED');
create type qc_status as enum ('NOT_STARTED','PENDING','PASSED','FAILED','NEEDS_REVIEW');
create type verification_status as enum ('UNVERIFIED','PENDING_PARTNER','VERIFIED');
create type size_kind as enum ('PANEL','ROLL','SAMPLE','MURAL');
create type data_origin as enum ('REAL','DEMO','IMPORTED');
create type workspace_role as enum ('OWNER','EDITOR','VIEWER');
create type job_status as enum ('QUEUED','RUNNING','SUCCEEDED','FAILED','CANCELLED','NEEDS_APPROVAL');
create type mockup_status as enum ('DRAFT','COMPOSITED','QC_FAILED','APPROVED','ARCHIVED');
create type content_status as enum ('DRAFT','APPROVED','SCHEDULED','PUBLISHED','FAILED','ARCHIVED');

-- ───────────────────────────── Yardımcılar ─────────────────────────────
create or replace function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- ───────────────────────────── Kimlik / çalışma alanı ─────────────────────────────
create table workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

-- users: auth.users'ın uygulama profili
create table users (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  locale text not null default 'tr-TR',
  created_at timestamptz not null default now()
);

create table workspace_members (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role workspace_role not null default 'VIEWER',
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create table brand_settings (
  workspace_id uuid primary key references workspaces(id) on delete cascade,
  settings jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references users(id)
);

create table integrations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  provider text not null,              -- etsy, pinterest, printseekers, anthropic, openai, make, ...
  status text not null default 'NOT_CONFIGURED', -- NOT_CONFIGURED | CONFIGURED | ERROR | DISABLED
  scopes text[] not null default '{}',
  -- Gizli anahtarlar burada TUTULMAZ. Sunucu ortam değişkenleri veya Supabase Vault kullanılır.
  config jsonb not null default '{}',
  monthly_cost_limit numeric(12,2),
  last_checked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, provider)
);

create table data_sources (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,                  -- "Etsy Open API", "eRank CSV", "Manual" ...
  kind text not null,                  -- API | CSV | XLSX | MANUAL | PUBLIC_PAGE
  access_terms_url text,
  terms_verified_at timestamptz,
  notes text,
  created_at timestamptz not null default now()
);

-- ───────────────────────────── Pazar istihbaratı ─────────────────────────────
-- Her metrik satırı: kaynak, URL, toplama tarihi, pazar, tanım, gerçek/tahmin, güven
create table market_research (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  data_source_id uuid references data_sources(id),
  source_url text,
  collected_at timestamptz not null,
  market text not null default 'US',
  keyword text,
  category text,
  metric_name text not null,
  metric_value numeric,
  metric_text text,
  metric_definition text not null,
  is_estimate boolean not null,
  confidence numeric(4,3) check (confidence between 0 and 1),
  origin data_origin not null default 'REAL',
  created_at timestamptz not null default now()
);
create index on market_research (workspace_id, keyword, collected_at desc);

create table competitors (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  shop_name text not null,
  shop_url text,
  segment text,                        -- HIGH_VOLUME | PREMIUM | EMERGING | NICHE | POD | ESTABLISHED_BRAND
  is_benchmark boolean not null default false,
  notes text,
  origin data_origin not null default 'REAL',
  created_at timestamptz not null default now(),
  unique (workspace_id, shop_name)
);

create table competitor_listings (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  competitor_id uuid references competitors(id) on delete set null,
  etsy_listing_id text,
  listing_url text,
  title text,
  category text,
  listing_created_at date,
  design_style text,
  main_motif text,
  target_room text,
  mockup_style text,
  dominant_colors text[],
  material_options text[],
  size_options text[],
  seo_keyword_clusters text[],
  origin data_origin not null default 'REAL',
  created_at timestamptz not null default now(),
  unique (workspace_id, etsy_listing_id)
);

-- Zaman serisi: her gözlem yeni satır (üzerine yazılmaz)
create table competitor_snapshots (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  competitor_listing_id uuid not null references competitor_listings(id) on delete cascade,
  observed_at timestamptz not null,
  data_source_id uuid references data_sources(id),
  bestseller_badge boolean,
  review_count integer,
  favorite_count integer,
  rating numeric(3,2),
  estimated_sales integer,             -- sağlayıcı tahmini, GERÇEK SATIŞ DEĞİL
  estimated_revenue numeric(12,2),
  estimates_provider text,
  sample_price numeric(10,2),          -- numune fiyatı tam boy ile karıştırılmaz
  full_size_price numeric(10,2),
  regular_price numeric(10,2),
  discounted_price numeric(10,2),
  shipping_price numeric(10,2),
  currency text default 'USD',
  image_urls text[]
);
create index on competitor_snapshots (competitor_listing_id, observed_at desc);

create table keywords (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  phrase text not null,
  market text not null default 'US',
  cluster text,
  intent text,                         -- PURCHASE | INSPIRATION | NAVIGATIONAL | UNKNOWN
  kind text,                           -- BROAD | NICHE | ROOM | LONG_TAIL
  created_at timestamptz not null default now(),
  unique (workspace_id, phrase, market)
);

-- Farklı platform hacimleri aynı metrik sayılmaz: provider + metric_name birlikte saklanır
create table keyword_metrics (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  keyword_id uuid not null references keywords(id) on delete cascade,
  data_source_id uuid references data_sources(id),
  provider text not null,
  metric_name text not null,
  metric_value numeric,
  metric_definition text,
  is_estimate boolean not null,
  confidence numeric(4,3),
  collected_at timestamptz not null,
  source_url text
);
create index on keyword_metrics (keyword_id, provider, metric_name, collected_at desc);

create table pinterest_trends (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  term text not null,
  region text default 'US',
  observed_at timestamptz not null,
  trend_index numeric,
  growth_pct numeric,
  category text,
  color_palette text[],
  source_url text,
  is_estimate boolean not null default false,
  confidence numeric(4,3),
  origin data_origin not null default 'REAL'
);

-- ───────────────────────────── Fırsatlar ─────────────────────────────
create table product_opportunities (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  concept text not null,
  product_type product_type,
  target_customer text,
  target_room text,
  primary_keyword text,
  secondary_keywords text[],
  market_evidence jsonb not null default '[]',
  competitor_refs uuid[],
  demand_indicators jsonb not null default '{}',
  competition_indicators jsonb not null default '{}',
  recommended_palette text[],
  main_motifs text[],
  differentiation_strategy text,
  pricing_opportunity text,
  production_requirements text,
  risk_factors text[],
  recommended_next_action text,
  status text not null default 'OPEN',
  origin data_origin not null default 'REAL',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Her skor hesaplaması ayrı kayıt (backtesting için)
create table opportunity_scores (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  opportunity_id uuid not null references product_opportunities(id) on delete cascade,
  computed_at timestamptz not null default now(),
  weights jsonb not null,
  factor_inputs jsonb not null,
  opportunity_score numeric(5,2),       -- null = veri yok
  data_confidence numeric(5,2) not null,
  coverage_pct numeric(5,2) not null,
  provisional boolean not null,
  classification text,
  missing_factors text[] not null default '{}'
);

-- ───────────────────────────── Ürün / tasarım ─────────────────────────────
create table collections (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,
  family text,
  description text,
  created_at timestamptz not null default now(),
  unique (workspace_id, name)
);

create table color_palettes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,
  colors jsonb not null,               -- [{name, hex}]
  created_at timestamptz not null default now()
);

create sequence product_sku_seq start 1;

create table products (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  sku text not null,
  name text not null,
  collection_id uuid references collections(id) on delete set null,
  opportunity_id uuid references product_opportunities(id) on delete set null,
  product_type product_type not null,
  current_design_version integer not null default 1,
  status lifecycle_status not null default 'DISCOVERED',
  repeat_width_in numeric(8,3) check (repeat_width_in > 0),
  repeat_height_in numeric(8,3) check (repeat_height_in > 0),
  repeat_type repeat_type,
  primary_keyword text,
  target_room text,
  design_style text,
  target_market text not null default 'US',
  processing_time_days integer,
  production_location text,
  etsy_listing_id text,
  opportunity_score numeric(5,2),
  data_confidence numeric(5,2),
  qc_status qc_status not null default 'NOT_STARTED',
  notes text,
  origin data_origin not null default 'REAL',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, sku),
  -- Mural ürünler tekrar tipi taşımaz; seamless ürünler NONE olamaz
  constraint mural_no_repeat check (product_type <> 'WALLPAPER_MURAL' or repeat_type is null or repeat_type = 'NONE'),
  constraint seamless_has_repeat check (product_type <> 'SEAMLESS_WALLPAPER' or repeat_type is null or repeat_type <> 'NONE')
);
create index on products (workspace_id, status);
create trigger products_updated before update on products for each row execute function set_updated_at();

create table design_versions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  version integer not null,
  brief jsonb not null default '{}',   -- Product Brief alanları
  prompt text,
  negative_prompt text,
  palette_id uuid references color_palettes(id),
  -- Half-wall vb. özel oranlar ürüne özel saklanır
  layout_spec jsonb not null default '{}',
  status text not null default 'DRAFT',
  created_at timestamptz not null default now(),
  unique (product_id, version)
);

create table artwork_assets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  design_version integer not null,
  stage file_stage not null,
  file_name text not null,
  storage_path text not null unique,
  mime_type text not null,
  bytes bigint not null,
  sha256 text not null,
  width_px integer,
  height_px integer,
  color_profile text,
  parent_asset_id uuid references artwork_assets(id),
  created_by uuid references users(id),
  created_at timestamptz not null default now()
);
create index on artwork_assets (product_id, design_version);

-- ORIGINAL dosyalar değiştirilemez (overwrite yasak)
create or replace function forbid_original_mutation() returns trigger language plpgsql as $$
begin
  if old.stage = 'ORIGINAL' then
    if tg_op = 'DELETE' then
      raise exception 'ORIGINAL artwork silinemez (asset %)', old.id;
    end if;
    if new.sha256 <> old.sha256 or new.storage_path <> old.storage_path or new.stage <> old.stage then
      raise exception 'ORIGINAL artwork değiştirilemez (asset %)', old.id;
    end if;
  end if;
  return coalesce(new, old);
end $$;
create trigger artwork_original_immutable before update or delete on artwork_assets
  for each row execute function forbid_original_mutation();

-- ───────────────────────────── Üretim kataloğu ─────────────────────────────
create table materials (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,
  supplier_material_id text,
  description text,
  verification verification_status not null default 'UNVERIFIED',
  -- [{claim, documentRef, verified}] — her iddia belgeyle ilişkilendirilir
  claims jsonb not null default '[]',
  active boolean not null default true,
  unique (workspace_id, name)
);

create table product_sizes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  kind size_kind not null,
  label text not null,
  width_in numeric(8,3) not null check (width_in > 0),
  height_in numeric(8,3) check (height_in > 0),
  verification verification_status not null default 'UNVERIFIED',
  source text,
  active boolean not null default true,
  unique (workspace_id, label)
);

create table supplier_catalog (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  supplier text not null default 'Printseekers',
  supplier_product_id text,
  material_id uuid references materials(id),
  product_type product_type,
  width numeric(8,3),
  height numeric(8,3),
  unit text not null default 'in',
  production_cost numeric(10,2),
  currency text not null default 'USD',
  shipping_cost numeric(10,2),
  destination_country text,
  processing_time_days integer,
  shipping_time_days integer,
  production_facility text,
  technical_specs jsonb not null default '{}',
  color_profile_requirement text,
  minimum_dpi integer,
  material_documentation_url text,
  certifications text[],
  installation_instructions text,
  return_restrictions text,
  last_verified_at timestamptz,
  verification_source text,
  -- Fiyat geçmişi korunur: yeni teklif = yeni satır
  valid_from timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table production_specifications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  design_version integer not null,
  print_asset_id uuid references artwork_assets(id),
  repeat_width_in numeric(8,3),
  repeat_height_in numeric(8,3),
  repeat_type repeat_type,
  required_dpi integer,
  color_profile text,
  verification verification_status not null default 'UNVERIFIED',
  notes text,
  created_at timestamptz not null default now()
);

create table product_variants (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  material_id uuid not null references materials(id),
  size_id uuid not null references product_sizes(id),
  production_cost numeric(10,2),       -- null = bilinmiyor (tahmin edilmez)
  shipping_cost numeric(10,2),
  price numeric(10,2),
  currency text not null default 'USD',
  cost_verified_at timestamptz,
  cost_source text,
  active boolean not null default true,
  unique (product_id, material_id, size_id)
);

-- ───────────────────────────── Mockup ─────────────────────────────
create table mockup_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  scene text not null,                 -- American Living Room, Nursery, ...
  room_image_path text,
  room_image_is_ai_generated boolean not null default true,
  wall_quad jsonb,                     -- 4 köşe [x,y]
  wall_mask_path text,
  occlusion_mask_path text,
  wall_width_in numeric(8,2),
  wall_height_in numeric(8,2),
  styling_tags text[],
  created_at timestamptz not null default now()
);

create table mockup_jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  template_id uuid references mockup_templates(id),
  source_asset_id uuid not null references artwork_assets(id),
  source_sha256 text not null,          -- kullanılan kaynak dosyanın hash'i
  params jsonb not null default '{}',   -- scale, offset, perspective, lighting
  status job_status not null default 'QUEUED',
  error text,
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create table mockup_assets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  mockup_job_id uuid not null references mockup_jobs(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  design_version integer not null,
  role text not null,                   -- HERO | WIDE | SECONDARY | CLOSE_UP | PINTEREST
  storage_path text not null,
  width_px integer not null,
  height_px integer not null,
  status mockup_status not null default 'DRAFT',
  approximate_scale boolean not null default false,
  created_at timestamptz not null default now()
);

create table quality_control_results (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  product_id uuid references products(id) on delete cascade,
  artwork_asset_id uuid references artwork_assets(id) on delete cascade,
  mockup_asset_id uuid references mockup_assets(id) on delete cascade,
  check_type text not null,             -- PRINT | MOCKUP | LISTING | COMMERCIAL
  check_name text not null,
  passed boolean,
  severity text,                        -- INFO | WARN | SEVERE
  score numeric,
  details jsonb not null default '{}',
  checked_at timestamptz not null default now()
);

-- ───────────────────────────── İlan / fiyat ─────────────────────────────
create table etsy_listings (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  etsy_listing_id text,
  state text not null default 'LOCAL_DRAFT', -- LOCAL_DRAFT | ETSY_DRAFT | ACTIVE | INACTIVE
  current_version integer not null default 1,
  published_at timestamptz,
  published_by uuid references users(id),  -- yayın kullanıcı onayı ile
  created_at timestamptz not null default now()
);

create table listing_versions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  listing_id uuid not null references etsy_listings(id) on delete cascade,
  version integer not null,
  design_version integer not null,
  title text not null,
  description text not null,
  primary_keyword text,
  secondary_keywords text[],
  attributes jsonb not null default '{}',
  alt_texts jsonb not null default '[]',
  gallery_plan jsonb not null default '[]',
  validation_report jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (listing_id, version)
);

create table listing_tags (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  listing_version_id uuid not null references listing_versions(id) on delete cascade,
  position smallint not null check (position between 1 and 13),
  tag text not null check (char_length(tag) between 1 and 20),
  unique (listing_version_id, position)
);

create table fee_schedules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,
  shop_country text not null,
  listing_fee numeric(10,4) not null,
  transaction_fee_pct numeric(6,5) not null,
  payment_processing_pct numeric(6,5) not null,
  payment_processing_fixed numeric(10,4) not null,
  regulatory_fee_pct numeric(6,5) not null default 0,
  currency_conversion_pct numeric(6,5) not null default 0,
  offsite_ads_pct numeric(6,5) not null default 0,
  refund_reserve_pct numeric(6,5) not null default 0,
  currency text not null default 'USD',
  verification verification_status not null default 'UNVERIFIED',
  source text,
  verified_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table pricing_calculations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  variant_id uuid not null references product_variants(id) on delete cascade,
  fee_schedule_id uuid references fee_schedules(id),
  inputs jsonb not null,
  breakdown jsonb,
  break_even_price numeric(10,2),
  minimum_acceptable_price numeric(10,2),
  target_margin_price numeric(10,2),
  competitive_price numeric(10,2),
  recommended_regular_price numeric(10,2),
  recommended_promotional_price numeric(10,2),
  contribution_profit numeric(10,2),
  contribution_margin_pct numeric(6,2),
  negative_contribution boolean not null,
  computed_at timestamptz not null default now()
);

-- ───────────────────────────── Pazarlama ─────────────────────────────
create table marketing_campaigns (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  channel text not null,               -- ETSY_ADS | PINTEREST | OTHER
  name text not null,
  budget_daily numeric(10,2),
  budget_approved_by uuid references users(id), -- harcama kullanıcı onayı ile
  status text not null default 'DRAFT',
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now()
);

create table pinterest_content (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  campaign_id uuid references marketing_campaigns(id),
  mockup_asset_id uuid references mockup_assets(id),
  content_type text not null,
  title text not null,
  description text not null,
  keywords text[],
  board text,
  alt_text text,
  destination_url text,
  utm jsonb not null default '{}',
  status content_status not null default 'DRAFT',
  scheduled_for timestamptz,
  published_at timestamptz,
  external_pin_id text,
  created_at timestamptz not null default now()
);

-- ───────────────────────────── Satış / performans ─────────────────────────────
create table orders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  external_order_id text,
  ordered_at timestamptz not null,
  is_sample boolean not null,
  gross_revenue numeric(12,2) not null,
  net_revenue numeric(12,2),
  contribution_profit numeric(12,2),
  currency text not null default 'USD',
  ship_country text,
  origin data_origin not null default 'REAL',
  created_at timestamptz not null default now(),
  unique (workspace_id, external_order_id)
);
create index on orders (workspace_id, ordered_at desc);

create table order_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  order_id uuid not null references orders(id) on delete cascade,
  product_id uuid references products(id) on delete set null,
  variant_id uuid references product_variants(id) on delete set null,
  quantity integer not null default 1 check (quantity > 0),
  unit_price numeric(10,2) not null,
  is_sample boolean not null
);

-- Zaman serisi; (gün, ürün, kaynak) başına bir satır, geçmiş korunur
create table daily_product_metrics (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  date date not null,
  product_id uuid references products(id) on delete cascade, -- null = mağaza geneli
  data_source_id uuid references data_sources(id),
  impressions integer,
  visits integer,
  favorites integer,
  add_to_cart integer,
  orders integer,
  full_size_orders integer,
  sample_orders integer,
  revenue numeric(12,2),
  ad_spend numeric(12,2),
  ad_revenue numeric(12,2),
  active_listings integer,
  origin data_origin not null default 'REAL',
  imported_at timestamptz not null default now()
);
create unique index daily_metrics_uniq on daily_product_metrics
  (workspace_id, date, coalesce(product_id, '00000000-0000-0000-0000-000000000000'::uuid), origin);

create table experiments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  product_id uuid references products(id) on delete cascade,
  hypothesis text not null,
  current_metrics jsonb not null default '{}',
  proposed_change text not null,
  variable_changed text not null,
  expected_effect text,
  test_duration_days integer,
  success_metric text,
  result text,
  confounders text[],
  next_action text,
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now()
);

create table optimization_recommendations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  product_id uuid references products(id) on delete cascade,
  diagnosis text not null,             -- HIGH_IMPRESSIONS_LOW_CTR, ...
  hypothesis text not null,
  rationale text,
  data_sources text[],
  expected_impact text,
  confidence numeric(4,3),
  status text not null default 'OPEN',
  created_at timestamptz not null default now()
);

-- ───────────────────────────── AI / otomasyon / denetim ─────────────────────────────
create table ai_agent_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  agent text not null,
  provider text not null,
  model text,
  input jsonb not null,
  output jsonb,
  sources jsonb not null default '[]',
  assumptions jsonb not null default '[]',
  confidence numeric(4,3),
  input_tokens integer,
  output_tokens integer,
  cost_usd numeric(10,4),
  status job_status not null default 'QUEUED',
  error text,
  cache_key text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index on ai_agent_runs (workspace_id, cache_key);

create table automation_jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  kind text not null,                  -- DAILY | WEEKLY | MONTHLY | MANUAL
  name text not null,
  schedule text,                       -- cron ifadesi
  enabled boolean not null default false,
  cost_limit_usd numeric(10,2),
  status job_status not null default 'QUEUED',
  attempts integer not null default 0,
  max_attempts integer not null default 3,
  last_run_at timestamptz,
  next_run_at timestamptz,
  last_error text,
  log jsonb not null default '[]',
  created_at timestamptz not null default now()
);

create table activity_logs (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  actor_id uuid references users(id),
  actor_label text not null,
  action text not null,
  entity_type text not null,
  entity_id text,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index on activity_logs (workspace_id, created_at desc);

-- Denetim kayıtları değiştirilemez / silinemez
create or replace function forbid_log_mutation() returns trigger language plpgsql as $$
begin raise exception 'activity_logs append-only'; end $$;
create trigger activity_logs_append_only before update or delete on activity_logs
  for each row execute function forbid_log_mutation();
