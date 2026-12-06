-- Vesper Fern Studio OS — kayıt başvuruları, mağazasız davet (kendi mağazasını kuran kullanıcılar),
-- portal mağaza bilgileri ve karşılama.
-- Canlı Supabase'de 20261214000001_figure_sizes_and_client_orders.sql'den sonra bir kez çalıştırılmalıdır.
--
-- 0) platform_accounts: bir mağazaya bağlı OLMADAN davet edilen ve girişte KENDİ mağazasını
--    (ve kendi Etsy/API anahtarlarını) kuran hesaplar. is_admin = platform yöneticisi
--    (başvuruları onaylar, başkalarını davet eder). Mevcut mağaza sahipleri yönetici olarak eklenir.
--    İlk mağaza yalnızca create_first_shop() ile açılır; eski create_workspace() herkese kapatılır.
--
-- 1) client_applications: herkese açık /basvuru sayfasından gelen başvurular. Supabase
--    kayıtları (sign-up) KAPALI kalır; başvuru yalnızca bu tabloya satır ekler. Sahip onaylarsa
--    uygulama müşteri kaydını (figure_clients) açar ve portal daveti gönderir.
--    Başvuru eklemek için doğrudan tablo izni yoktur: yalnızca submit_client_application()
--    fonksiyonu (anonim çağrılabilir; uzunluk, tekrar ve hız sınırı kontrolleriyle).
-- 2) figure_clients: iletişim adı, telefon, Etsy mağaza linki ve portal karşılamasının
--    tamamlanma zamanı. Müşteri kendi mağaza bilgilerini yalnızca portal_update_shop()
--    ile, belirli alanlarla güncelleyebilir (tabloya doğrudan yazma izni yoktur).

-- ───────────────────────────── Platform hesapları ─────────────────────────────
create table if not exists platform_accounts (
  user_id uuid primary key references users(id) on delete cascade,
  email text,
  is_admin boolean not null default false,
  invited_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
insert into platform_accounts (user_id, email, is_admin)
  select distinct wm.user_id, u.display_name, true from workspace_members wm left join users u on u.id = wm.user_id where wm.role = 'OWNER'
  on conflict (user_id) do update set is_admin = true;

create or replace function is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from platform_accounts where user_id = auth.uid() and is_admin);
$$;

alter table platform_accounts enable row level security;
drop policy if exists platform_accounts_select on platform_accounts;
drop policy if exists platform_accounts_insert on platform_accounts;
drop policy if exists platform_accounts_update on platform_accounts;
drop policy if exists platform_accounts_delete on platform_accounts;
create policy platform_accounts_select on platform_accounts for select using (user_id = auth.uid() or is_platform_admin());
create policy platform_accounts_insert on platform_accounts for insert with check (is_platform_admin());
create policy platform_accounts_update on platform_accounts for update using (is_platform_admin() and user_id <> auth.uid()) with check (is_platform_admin());
create policy platform_accounts_delete on platform_accounts for delete using (is_platform_admin() and user_id <> auth.uid());

-- İlk mağaza: platform hesabı olan (ya da sistemde hiç mağaza yokken ilk kurulum yapan) kullanıcı.
create or replace function create_first_shop(p_name text, p_business_type text, p_sku_prefix text) returns uuid
language plpgsql security definer set search_path = public as $$
declare ws uuid; bootstrap boolean;
begin
  if auth.uid() is null then raise exception 'oturum gerekli'; end if;
  bootstrap := not exists (select 1 from workspaces);
  if not bootstrap and not exists (select 1 from platform_accounts where user_id = auth.uid()) then
    raise exception 'MAGAZA_IZIN_YOK';
  end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'mağaza adı gerekli'; end if;
  insert into users (id) values (auth.uid()) on conflict (id) do nothing;
  insert into workspaces (name, business_type, sku_prefix) values (trim(p_name), p_business_type, p_sku_prefix) returning id into ws;
  insert into workspace_members (workspace_id, user_id, role) values (ws, auth.uid(), 'OWNER');
  if bootstrap then
    insert into platform_accounts (user_id, is_admin) values (auth.uid(), true) on conflict (user_id) do update set is_admin = true;
  end if;
  return ws;
end $$;
revoke all on function create_first_shop(text, text, text) from public;
revoke all on function create_workspace(text) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'grant execute on function create_first_shop(text, text, text) to authenticated';
    execute 'revoke all on function create_workspace(text) from anon, authenticated';
  end if;
end $$;

-- ───────────────────────────── Müşteri kaydı ek alanları ─────────────────────────────
alter table figure_clients add column if not exists contact_name text;
alter table figure_clients add column if not exists phone text;
alter table figure_clients add column if not exists etsy_shop_url text;
alter table figure_clients add column if not exists onboarded_at timestamptz;

-- ───────────────────────────── Başvurular ─────────────────────────────
create table if not exists client_applications (
  id uuid primary key default gen_random_uuid(),
  -- STUDIO_USER: Studio OS'u kendi mağazası için kullanmak isteyen (mağazaya bağlı değil, workspace NULL).
  -- PRODUCTION_CLIENT: üretim müşterisi (hedef mağazanın müşteri portalı).
  kind text not null default 'PRODUCTION_CLIENT' check (kind in ('STUDIO_USER','PRODUCTION_CLIENT')),
  workspace_id uuid references workspaces(id) on delete cascade,
  status text not null default 'PENDING' check (status in ('PENDING','APPROVED','REJECTED')),
  contact_name text not null check (length(trim(contact_name)) between 2 and 120),
  email text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 254),
  phone text check (phone is null or length(phone) <= 40),
  etsy_shop_name text not null check (length(trim(etsy_shop_name)) between 2 and 120),
  etsy_shop_url text check (etsy_shop_url is null or length(etsy_shop_url) <= 300),
  products text check (products is null or length(products) <= 1000),
  monthly_orders text check (monthly_orders is null or length(monthly_orders) <= 40),
  message text check (message is null or length(message) <= 2000),
  decision_note text check (decision_note is null or length(decision_note) <= 1000),
  client_id uuid references figure_clients(id) on delete set null,
  reviewed_by uuid references users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'PENDING') = (reviewed_at is null)),
  check ((kind = 'STUDIO_USER') = (workspace_id is null))
);
create index if not exists client_applications_ws_idx on client_applications (workspace_id, status, created_at desc);
-- Aynı e-postadan aynı mağazaya aynı anda tek bekleyen başvuru
create unique index if not exists client_applications_pending_email on client_applications (kind, coalesce(workspace_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(email)) where status = 'PENDING';
drop trigger if exists client_applications_updated on client_applications;
create trigger client_applications_updated before update on client_applications for each row execute function set_updated_at();

alter table client_applications enable row level security;
drop policy if exists client_applications_select on client_applications;
drop policy if exists client_applications_update on client_applications;
drop policy if exists client_applications_delete on client_applications;
-- Üretim müşterisi başvurusu: hedef mağazanın sahibi; Studio OS kullanıcı başvurusu: platform yöneticisi.
-- INSERT politikası yok (yalnızca submit_client_application()).
create policy client_applications_select on client_applications for select using (
  case when workspace_id is null then is_platform_admin() else is_workspace_owner(workspace_id) end);
create policy client_applications_update on client_applications for update
  using (case when workspace_id is null then is_platform_admin() else is_workspace_owner(workspace_id) end)
  with check (case when workspace_id is null then is_platform_admin() else is_workspace_owner(workspace_id) end);
create policy client_applications_delete on client_applications for delete using (
  case when workspace_id is null then is_platform_admin() else is_workspace_owner(workspace_id) end);

-- Herkese açık başvuru. Studio OS kullanıcısı → mağazasız; üretim müşterisi → iş modeline uyan en eski mağaza.
create or replace function submit_client_application(
  p_kind text, p_business_type text, p_contact_name text, p_email text, p_phone text,
  p_etsy_shop_name text, p_etsy_shop_url text, p_products text, p_monthly_orders text, p_message text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  ws uuid;
  new_id uuid;
  e text := lower(trim(coalesce(p_email, '')));
begin
  if p_kind = 'PRODUCTION_CLIENT' then
    select id into ws from workspaces where business_type = p_business_type order by created_at limit 1;
    if ws is null then raise exception 'BASVURU_MAGAZA_YOK'; end if;
  elsif p_kind is distinct from 'STUDIO_USER' then
    raise exception 'BASVURU_TUR';
  end if;
  -- Kaba hız sınırı: son 1 saatte en fazla 30, toplamda en fazla 300 bekleyen başvuru.
  if (select count(*) from client_applications where created_at > now() - interval '1 hour') >= 30
     or (select count(*) from client_applications where status = 'PENDING') >= 300 then
    raise exception 'BASVURU_LIMIT';
  end if;
  if exists (select 1 from client_applications where kind = p_kind and workspace_id is not distinct from ws and lower(email) = e and status = 'PENDING') then
    raise exception 'BASVURU_TEKRAR';
  end if;
  insert into client_applications (kind, workspace_id, contact_name, email, phone, etsy_shop_name, etsy_shop_url, products, monthly_orders, message)
  values (p_kind, ws, trim(p_contact_name), e, nullif(trim(p_phone), ''), trim(p_etsy_shop_name), nullif(trim(p_etsy_shop_url), ''),
          nullif(trim(p_products), ''), nullif(trim(p_monthly_orders), ''), nullif(trim(p_message), ''))
  returning id into new_id;
  return new_id;
end $$;
revoke all on function submit_client_application(text, text, text, text, text, text, text, text, text, text) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'grant execute on function submit_client_application(text, text, text, text, text, text, text, text, text, text) to anon, authenticated';
  end if;
end $$;

-- ───────────────────────────── Portal: mağaza bilgileri + karşılama ─────────────────────────────
create or replace function portal_update_shop(
  p_client uuid, p_contact_name text, p_phone text, p_etsy_shop_name text, p_etsy_shop_url text
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_client_user(p_client) then raise exception 'Bu müşteri kaydına erişiminiz yok'; end if;
  if length(coalesce(p_contact_name, '')) > 120 or length(coalesce(p_phone, '')) > 40
     or length(coalesce(p_etsy_shop_name, '')) > 120 or length(coalesce(p_etsy_shop_url, '')) > 300 then
    raise exception 'Alan çok uzun';
  end if;
  update figure_clients set
    contact_name = nullif(trim(p_contact_name), ''),
    phone = nullif(trim(p_phone), ''),
    etsy_shop_name = nullif(trim(p_etsy_shop_name), ''),
    etsy_shop_url = nullif(trim(p_etsy_shop_url), '')
  where id = p_client;
end $$;

create or replace function portal_complete_onboarding(p_client uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_client_user(p_client) then raise exception 'Bu müşteri kaydına erişiminiz yok'; end if;
  update figure_clients set onboarded_at = coalesce(onboarded_at, now()) where id = p_client;
end $$;

revoke all on function portal_update_shop(uuid, text, text, text, text) from public;
revoke all on function portal_complete_onboarding(uuid) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'grant execute on function portal_update_shop(uuid, text, text, text, text) to authenticated';
    execute 'grant execute on function portal_complete_onboarding(uuid) to authenticated';
  end if;
end $$;
