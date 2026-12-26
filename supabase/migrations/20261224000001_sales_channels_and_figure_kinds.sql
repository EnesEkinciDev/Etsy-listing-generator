-- Craftspire — çoklu satış kanalı (Etsy, Shopify, diğer) ve figür çeşitleri
-- Canlı Supabase'de 20261217000001_platform_admin_access.sql'den sonra bir kez çalıştırılmalıdır.
--
-- figure_specs.kind: figürün çeşidi (tam figür, büst, diorama, minyatür, chibi). Hepsi aynı boy,
--   maliyet ve ilan akışını kullanır; mevcut figürler FIGURE olur.
-- sales_channels: mağazanın sattığı yerler. channel_listings: ürünün o kanaldaki durumu.
-- Boş ücret = bilinmiyor (0 değil).

alter table figure_specs add column if not exists kind text not null default 'FIGURE'
  check (kind in ('FIGURE','BUST','DIORAMA','MINIATURE','CHIBI'));

create or replace function product_workspace_of(p uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select workspace_id from products where id = p;
$$;

create table if not exists sales_channels (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  kind text not null check (kind in ('ETSY','SHOPIFY','OTHER')),
  name text not null check (length(trim(name)) >= 2),
  url text,
  price_adjustment_pct numeric(6,2) not null default 0 check (price_adjustment_pct between -90 and 300),
  -- Etsy ücretleri fee_schedules'tan gelir; bu alanlar diğer kanallar içindir (oran 0–1).
  commission_pct numeric(6,4) check (commission_pct between 0 and 1),
  payment_pct numeric(6,4) check (payment_pct between 0 and 1),
  payment_fixed numeric(8,2) check (payment_fixed >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, name)
);
-- Bir mağazada tek Etsy ve tek Shopify kanalı: bağlantı anahtarları mağaza başına birdir.
create unique index if not exists sales_channels_single_kind on sales_channels (workspace_id, kind) where kind in ('ETSY','SHOPIFY');

create or replace function sales_channel_workspace(c uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select workspace_id from sales_channels where id = c;
$$;

create table if not exists channel_listings (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  channel_id uuid not null references sales_channels(id) on delete cascade,
  state text not null default 'PREPARING' check (state in ('PREPARING','SENT_DRAFT','LIVE','PAUSED')),
  external_id text,
  external_url text,
  last_sent_at timestamptz,
  confirmed_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, channel_id),
  check (workspace_id = product_workspace_of(product_id)),
  check (workspace_id = sales_channel_workspace(channel_id)),
  -- "Yayında" demek için bağlantı ve teyit eden kullanıcı; "gönderildi" demek için kanaldaki kimlik zorunlu.
  constraint channel_listing_live_confirmed check (state <> 'LIVE' or (external_url is not null and confirmed_by is not null)),
  constraint channel_listing_sent_has_id check (state <> 'SENT_DRAFT' or external_id is not null)
);
create index if not exists channel_listings_channel_idx on channel_listings (channel_id);

-- Her mağaza Etsy kanalıyla başlar (mevcut mağazalar dahil).
create or replace function create_default_sales_channel() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into sales_channels (workspace_id, kind, name) values (new.id, 'ETSY', 'Etsy') on conflict do nothing;
  return new;
end $$;
revoke all on function create_default_sales_channel() from public;
drop trigger if exists workspaces_default_channel on workspaces;
create trigger workspaces_default_channel after insert on workspaces for each row execute function create_default_sales_channel();
insert into sales_channels (workspace_id, kind, name) select id, 'ETSY', 'Etsy' from workspaces on conflict do nothing;

-- updated_at + RLS (ekip üyesi okur, yazma yetkisi olan yazar)
do $$
declare t text;
begin
  foreach t in array array['sales_channels','channel_listings'] loop
    execute format('drop trigger if exists %I on %I', t || '_updated', t);
    execute format('create trigger %I before update on %I for each row execute function set_updated_at()', t || '_updated', t);
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('drop policy if exists %I on %I', t || '_insert', t);
    execute format('drop policy if exists %I on %I', t || '_update', t);
    execute format('drop policy if exists %I on %I', t || '_delete', t);
    execute format('create policy %I on %I for select using (is_workspace_member(workspace_id))', t || '_select', t);
    execute format('create policy %I on %I for insert with check (can_write_workspace(workspace_id))', t || '_insert', t);
    execute format('create policy %I on %I for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id))', t || '_update', t);
    execute format('create policy %I on %I for delete using (can_write_workspace(workspace_id))', t || '_delete', t);
  end loop;
end $$;
