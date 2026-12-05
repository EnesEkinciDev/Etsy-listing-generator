-- Vesper Fern Studio OS — ekip yetkileri + 3D müşteri portalı
-- Canlı Supabase'de 20261208000001_listing_studio.sql'den sonra bir kez çalıştırılmalıdır.
--
-- 1) Ekip: workspace_members.modules ile her üyenin görebileceği panel modülleri.
--    NULL = rolün izin verdiği tüm modüller. OWNER her zaman her şeyi görür.
-- 2) Müşteri portalı: 3D işi yaptığımız müşteriler (figure_clients) ayrı bir kullanıcı
--    tipidir. Müşteri kullanıcıları workspace üyesi DEĞİLDİR; yalnızca kendi müşteri
--    kaydına bağlı siparişleri ve kazançları görür (RLS).

-- ───────────────────────────── Ekip modül yetkileri ─────────────────────────────
alter table workspace_members add column if not exists modules text[];
alter table workspace_members drop constraint if exists workspace_members_modules_check;
alter table workspace_members add constraint workspace_members_modules_check
  check (modules is null or modules <@ array['dashboard','intelligence','opportunities','products','design-studio','production',
    'mockup-studio','listings','pricing','pinterest','analytics','automations','settings','clients']::text[]);

create or replace function has_module(ws uuid, m text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspace_members wm
                 where wm.workspace_id = ws and wm.user_id = auth.uid()
                   and (wm.role = 'OWNER' or wm.modules is null or m = any(wm.modules)));
$$;

-- Ekip arkadaşları birbirinin profil adını (e-posta) görebilsin.
drop policy if exists users_same_workspace on users;
create policy users_same_workspace on users for select using (
  exists (select 1 from workspace_members a join workspace_members b on a.workspace_id = b.workspace_id
          where a.user_id = auth.uid() and b.user_id = users.id)
);

-- Sahip kendi rolünü düşüremez / kendini silemez; her workspace'te en az bir OWNER kalır.
create or replace function keep_one_owner() returns trigger language plpgsql as $$
begin
  if (tg_op = 'DELETE' or new.role <> 'OWNER') and old.role = 'OWNER'
     and not exists (select 1 from workspace_members where workspace_id = old.workspace_id and role = 'OWNER' and user_id <> old.user_id) then
    raise exception 'workspace en az bir sahip (OWNER) içermeli';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists workspace_members_keep_owner on workspace_members;
create trigger workspace_members_keep_owner before update or delete on workspace_members
  for each row execute function keep_one_owner();

-- Davet: e-postadan kullanıcı kimliği. Yalnızca service_role (sunucu) çağırabilir.
create or replace function find_user_id_by_email(p_email text) returns uuid
language sql stable security definer set search_path = public, auth as $$
  select id from auth.users where lower(email) = lower(trim(p_email)) limit 1;
$$;
revoke all on function find_user_id_by_email(text) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function find_user_id_by_email(text) from anon, authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function find_user_id_by_email(text) to service_role';
  end if;
end $$;

-- ───────────────────────────── 3D müşterileri ─────────────────────────────
create table if not exists figure_clients (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null check (length(trim(name)) >= 2),
  contact_email text,
  etsy_shop_name text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, name)
);
create trigger figure_clients_updated before update on figure_clients for each row execute function set_updated_at();

-- Müşteri portalı kullanıcıları (auth kullanıcısı ↔ müşteri)
create table if not exists client_users (
  client_id uuid not null references figure_clients(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  -- Ekip, müşteri kullanıcısının profilini (users) göremez; davet e-postası burada tutulur.
  email text,
  created_at timestamptz not null default now(),
  primary key (client_id, user_id)
);
create index if not exists client_users_user_idx on client_users (user_id);

create or replace function is_client_user(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from client_users cu where cu.client_id = c and cu.user_id = auth.uid());
$$;

create or replace function client_workspace(c uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select workspace_id from figure_clients where id = c;
$$;

-- Ekip tarafı: müşteriler modülü yetkisi
create or replace function can_read_clients(ws uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_workspace_member(ws) and has_module(ws, 'clients');
$$;
create or replace function can_write_clients(ws uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select can_write_workspace(ws) and has_module(ws, 'clients');
$$;

-- Müşteri siparişleri (Etsy "Order Items" / "Orders" CSV'si veya Excel'den)
create table if not exists client_orders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  client_id uuid not null references figure_clients(id) on delete cascade,
  dedupe_key text not null,
  source_type text not null default 'MANUAL' check (source_type in ('ETSY_ORDER_ITEMS','ETSY_ORDERS','MANUAL')),
  external_order_id text,
  transaction_id text,
  sale_date date,
  item_name text,
  variations text,
  sku text,
  quantity integer check (quantity is null or quantity > 0),
  item_total numeric(12,2) check (item_total is null or item_total >= 0),
  currency text not null default 'USD',
  ship_name text,
  ship_address1 text,
  ship_address2 text,
  ship_city text,
  ship_state text,
  ship_zip text,
  ship_country text,
  date_shipped date,
  status text not null default 'RECEIVED' check (status in ('RECEIVED','IN_PRODUCTION','SHIPPED','CANCELLED')),
  tracking_code text,
  team_note text,
  origin data_origin not null default 'IMPORTED',
  uploaded_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, dedupe_key),
  check (workspace_id = client_workspace(client_id))
);
create index if not exists client_orders_client_idx on client_orders (client_id, sale_date desc);
create trigger client_orders_updated before update on client_orders for each row execute function set_updated_at();

-- Aylık kazançlar: müşterinin girdiği Etsy rakamları + ekibin girdiği "bizim payımız".
-- Eksik değer NULL kalır (0 ile doldurulmaz).
create table if not exists client_earnings (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  client_id uuid not null references figure_clients(id) on delete cascade,
  period_month date not null check (extract(day from period_month) = 1),
  gross_sales numeric(12,2) check (gross_sales is null or gross_sales >= 0),
  etsy_fees numeric(12,2) check (etsy_fees is null or etsy_fees >= 0),
  ad_spend numeric(12,2) check (ad_spend is null or ad_spend >= 0),
  net_earnings numeric(12,2),
  our_share numeric(12,2) check (our_share is null or our_share >= 0),
  currency text not null default 'USD',
  client_note text,
  team_note text,
  origin data_origin not null default 'REAL',
  entered_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, period_month),
  check (workspace_id = client_workspace(client_id))
);
create trigger client_earnings_updated before update on client_earnings for each row execute function set_updated_at();

-- Müşteri kullanıcıları ekip alanlarını (payımız, ekip notu) değiştiremez.
create or replace function protect_team_fields() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or can_write_clients(new.workspace_id) then return new; end if;
  if tg_table_name = 'client_earnings' then
    new.entered_by := auth.uid();
    if tg_op = 'INSERT' then new.our_share := null; new.team_note := null; new.origin := 'REAL';
    else new.our_share := old.our_share; new.team_note := old.team_note; new.origin := old.origin;
         new.client_id := old.client_id; new.workspace_id := old.workspace_id; end if;
  elsif tg_table_name = 'client_orders' then
    new.uploaded_by := auth.uid();
    if tg_op = 'INSERT' then new.status := 'RECEIVED'; new.tracking_code := null; new.team_note := null; end if;
  end if;
  return new;
end $$;
create trigger client_earnings_protect before insert or update on client_earnings for each row execute function protect_team_fields();
create trigger client_orders_protect before insert on client_orders for each row execute function protect_team_fields();

-- ───────────────────────────── RLS ─────────────────────────────
alter table figure_clients enable row level security;
create policy figure_clients_select on figure_clients for select using (can_read_clients(workspace_id) or is_client_user(id));
create policy figure_clients_insert on figure_clients for insert with check (can_write_clients(workspace_id));
create policy figure_clients_update on figure_clients for update using (can_write_clients(workspace_id)) with check (can_write_clients(workspace_id));
create policy figure_clients_delete on figure_clients for delete using (is_workspace_owner(workspace_id));

alter table client_users enable row level security;
create policy client_users_select on client_users for select using (user_id = auth.uid() or can_read_clients(workspace_id));
create policy client_users_insert on client_users for insert with check (is_workspace_owner(workspace_id) and workspace_id = client_workspace(client_id));
create policy client_users_delete on client_users for delete using (is_workspace_owner(workspace_id));

alter table client_orders enable row level security;
create policy client_orders_select on client_orders for select using (can_read_clients(workspace_id) or is_client_user(client_id));
create policy client_orders_insert on client_orders for insert with check (can_write_clients(workspace_id) or is_client_user(client_id));
create policy client_orders_update on client_orders for update using (can_write_clients(workspace_id)) with check (can_write_clients(workspace_id));
create policy client_orders_delete on client_orders for delete using (can_write_clients(workspace_id));

alter table client_earnings enable row level security;
create policy client_earnings_select on client_earnings for select using (can_read_clients(workspace_id) or is_client_user(client_id));
create policy client_earnings_insert on client_earnings for insert with check (can_write_clients(workspace_id) or is_client_user(client_id));
create policy client_earnings_update on client_earnings for update
  using (can_write_clients(workspace_id) or is_client_user(client_id))
  with check (can_write_clients(workspace_id) or is_client_user(client_id));
create policy client_earnings_delete on client_earnings for delete using (can_write_clients(workspace_id));

-- Portal işlemlerinin denetim kaydı: müşteri kullanıcısı yalnızca kendi müşterisinin
-- workspace'ine ve yalnızca 'client_portal' türünde kayıt ekleyebilir.
drop policy if exists activity_logs_client_insert on activity_logs;
create policy activity_logs_client_insert on activity_logs for insert with check (
  entity_type = 'client_portal' and actor_id = auth.uid()
  and exists (select 1 from client_users cu where cu.user_id = auth.uid() and cu.workspace_id = activity_logs.workspace_id
              and cu.client_id::text = activity_logs.entity_id)
);
