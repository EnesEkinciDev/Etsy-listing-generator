-- Vesper Fern Studio OS — "Fiyat yönetimi" yetkisi + yönetici AI promptları + figür AI ilanı
-- Canlı Supabase'de 20261211000001_client_pricing.sql'den sonra bir kez çalıştırılmalıdır.
--
-- 1) workspace_members.permissions: modüllerden bağımsız, açıkça verilen özel yetkiler.
--    'price-management' = müşteri fiyat listesini düzenleme + siparişe elle tutar.
--    OWNER her zaman sahiptir; VIEWER yazamaz. modules = null (tüm modüller) bunu VERMEZ.
-- 2) ai_prompts: mağaza başına düzenlenebilir AI ilan talimatı (yalnızca sahip yazar).
-- 3) figure_listing_ai: 3D figür ürünleri için son AI ilan çıktısı.

-- ───────────────────────────── Özel yetkiler ─────────────────────────────
alter table workspace_members add column if not exists permissions text[] not null default '{}';
alter table workspace_members drop constraint if exists workspace_members_permissions_check;
alter table workspace_members add constraint workspace_members_permissions_check
  check (permissions <@ array['price-management']::text[]);

create or replace function has_permission(ws uuid, p text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspace_members wm
                 where wm.workspace_id = ws and wm.user_id = auth.uid()
                   and (wm.role = 'OWNER' or (wm.role = 'EDITOR' and p = any(wm.permissions))));
$$;

-- Fiyat listesi: herkes (Müşteriler modülü) görür, yalnızca fiyat yöneticileri yazar.
drop policy if exists client_price_rules_insert on client_price_rules;
drop policy if exists client_price_rules_update on client_price_rules;
drop policy if exists client_price_rules_delete on client_price_rules;
create policy client_price_rules_insert on client_price_rules for insert
  with check (can_write_clients(workspace_id) and has_permission(workspace_id, 'price-management'));
create policy client_price_rules_update on client_price_rules for update
  using (can_write_clients(workspace_id) and has_permission(workspace_id, 'price-management'))
  with check (can_write_clients(workspace_id) and has_permission(workspace_id, 'price-management'));
create policy client_price_rules_delete on client_price_rules for delete
  using (can_write_clients(workspace_id) and has_permission(workspace_id, 'price-management'));

-- Eklemede elle tutar yalnızca fiyat yöneticisinden kabul edilir; diğerleri fiyat listesinden hesaplanır.
create or replace function price_client_order() returns trigger
language plpgsql security definer set search_path = public as $$
declare rule client_price_rules;
begin
  if new.price_manual and (auth.uid() is null or (can_write_clients(new.workspace_id) and has_permission(new.workspace_id, 'price-management'))) then
    return new;
  end if;
  new.price_manual := false;
  if new.price_rule_id is not null then
    select * into rule from client_price_rules
     where id = new.price_rule_id and active and workspace_id = new.workspace_id and (client_id is null or client_id = new.client_id);
  end if;
  if rule.id is null then
    select * into rule from client_price_rules where id = match_price_rule(new.workspace_id, new.client_id, new.sku, new.item_name, new.variations);
  end if;
  if rule.id is null then
    new.price_rule_id := null; new.unit_price := null; new.amount_due := null;
  else
    new.price_rule_id := rule.id;
    new.unit_price := rule.unit_price;
    new.amount_due := round(rule.unit_price * coalesce(new.quantity, 1), 2);
  end if;
  return new;
end $$;

-- Güncellemede elle tutar girmek / değiştirmek / kaldırmak fiyat yöneticisi ister.
-- (Elle olmayan satırların fiyat listesinden yeniden hesaplanması herkese açıktır.)
create or replace function protect_manual_price() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or has_permission(new.workspace_id, 'price-management') then return new; end if;
  if new.price_manual or old.price_manual then
    if new.price_manual is distinct from old.price_manual
       or new.amount_due is distinct from old.amount_due
       or new.unit_price is distinct from old.unit_price
       or new.price_rule_id is distinct from old.price_rule_id then
      raise exception 'Elle tutar için “Fiyat yönetimi” yetkisi gerekir.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists client_orders_manual_price on client_orders;
create trigger client_orders_manual_price before update on client_orders for each row execute function protect_manual_price();

-- ───────────────────────────── AI promptları ─────────────────────────────
create table if not exists ai_prompts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  prompt_key text not null check (prompt_key in ('LISTING')),
  instructions text not null check (char_length(btrim(instructions)) between 20 and 8000),
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, prompt_key)
);
drop trigger if exists ai_prompts_updated on ai_prompts;
create trigger ai_prompts_updated before update on ai_prompts for each row execute function set_updated_at();

alter table ai_prompts enable row level security;
-- AI ile ilan üreten her üye okur; yalnızca mağaza sahibi yazar.
drop policy if exists ai_prompts_select on ai_prompts;
create policy ai_prompts_select on ai_prompts for select using (is_workspace_member(workspace_id));
drop policy if exists ai_prompts_insert on ai_prompts;
create policy ai_prompts_insert on ai_prompts for insert with check (is_workspace_owner(workspace_id));
drop policy if exists ai_prompts_update on ai_prompts;
create policy ai_prompts_update on ai_prompts for update using (is_workspace_owner(workspace_id)) with check (is_workspace_owner(workspace_id));
drop policy if exists ai_prompts_delete on ai_prompts;
create policy ai_prompts_delete on ai_prompts for delete using (is_workspace_owner(workspace_id));

-- ───────────────────────────── Figür AI ilanı ─────────────────────────────
create table if not exists figure_listing_ai (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  product_id uuid not null unique references products(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 140),
  tags text[] not null default '{}' check (cardinality(tags) <= 13),
  intro text not null check (char_length(intro) between 1 and 2000),
  provider text not null,
  model text not null,
  notes text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists figure_listing_ai_ws on figure_listing_ai (workspace_id);
drop trigger if exists figure_listing_ai_updated on figure_listing_ai;
create trigger figure_listing_ai_updated before update on figure_listing_ai for each row execute function set_updated_at();

alter table figure_listing_ai enable row level security;
drop policy if exists figure_listing_ai_select on figure_listing_ai;
create policy figure_listing_ai_select on figure_listing_ai for select using (is_workspace_member(workspace_id));
drop policy if exists figure_listing_ai_insert on figure_listing_ai;
create policy figure_listing_ai_insert on figure_listing_ai for insert with check (can_write_workspace(workspace_id));
drop policy if exists figure_listing_ai_update on figure_listing_ai;
create policy figure_listing_ai_update on figure_listing_ai for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
drop policy if exists figure_listing_ai_delete on figure_listing_ai;
create policy figure_listing_ai_delete on figure_listing_ai for delete using (can_write_workspace(workspace_id));
