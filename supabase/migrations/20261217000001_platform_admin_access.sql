-- Craftspire — platform yöneticisinin tüm mağazalara tam erişimi.
-- Karar (Enes, 2026-12-12): platform yöneticisi (platform_accounts.is_admin) her müşteri
-- mağazasının panelini her zaman sahip (OWNER) yetkisiyle açabilir; ayrı bir destek adımı yoktur.
-- Uygulama: tüm RLS'in dayandığı üyelik/yetki fonksiyonları is_platform_admin() için true döner.
-- Yapılan her işlem uygulamadaki audit() kaydına kullanıcı kimliğiyle düşer.

create or replace function is_workspace_member(ws uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspace_members m where m.workspace_id = ws and m.user_id = auth.uid())
      or (ws is not null and is_platform_admin());
$$;

create or replace function can_write_workspace(ws uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspace_members m
                 where m.workspace_id = ws and m.user_id = auth.uid() and m.role in ('OWNER','EDITOR'))
      or (ws is not null and is_platform_admin());
$$;

create or replace function is_workspace_owner(ws uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspace_members m
                 where m.workspace_id = ws and m.user_id = auth.uid() and m.role = 'OWNER')
      or (ws is not null and is_platform_admin());
$$;

create or replace function has_module(ws uuid, m text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspace_members wm
                 where wm.workspace_id = ws and wm.user_id = auth.uid()
                   and (wm.role = 'OWNER' or wm.modules is null or m = any(wm.modules)))
      or (ws is not null and is_platform_admin());
$$;

create or replace function has_permission(ws uuid, p text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspace_members wm
                 where wm.workspace_id = ws and wm.user_id = auth.uid()
                   and (wm.role = 'OWNER' or (wm.role = 'EDITOR' and p = any(wm.permissions))))
      or (ws is not null and is_platform_admin());
$$;

-- Platform yöneticisi "Tüm mağazalar" ekranında mağaza sahiplerinin adını/e-postasını görür.
drop policy if exists users_platform_admin on users;
create policy users_platform_admin on users for select using (is_platform_admin());

-- ───────────────────────────── Platform varsayılanları ─────────────────────────────
-- Platform yöneticisinin belirlediği ana ayarlar. Mağaza kendi değerini kaydetmediyse bunlar
-- geçerlidir (canlı miras): yönetici değiştirince bütün müşteri mağazalarına yansır.
--   LISTING_PROMPT: { "instructions": "..." }  — kapsam iş modeli (WALLPAPER_POD | FIGURE_3D)
--   FEE_SCHEDULE:   FeeSchedule JSON            — kapsam ALL
create table if not exists platform_defaults (
  key text not null check (key in ('LISTING_PROMPT', 'FEE_SCHEDULE')),
  scope text not null check (scope in ('ALL', 'WALLPAPER_POD', 'FIGURE_3D')),
  value jsonb not null check (jsonb_typeof(value) = 'object'),
  updated_by text,
  updated_at timestamptz not null default now(),
  primary key (key, scope),
  check ((key = 'FEE_SCHEDULE') = (scope = 'ALL'))
);
drop trigger if exists platform_defaults_updated on platform_defaults;
create trigger platform_defaults_updated before update on platform_defaults for each row execute function set_updated_at();

alter table platform_defaults enable row level security;
drop policy if exists platform_defaults_select on platform_defaults;
drop policy if exists platform_defaults_write on platform_defaults;
-- Oturumlu herkes okur (mağazalar mirası uygular); yalnızca platform yöneticisi yazar.
create policy platform_defaults_select on platform_defaults for select using (auth.uid() is not null);
create policy platform_defaults_write on platform_defaults for all using (is_platform_admin()) with check (is_platform_admin());
