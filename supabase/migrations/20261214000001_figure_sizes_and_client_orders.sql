-- Vesper Fern Studio OS — 3D boyut listesi + boyut başına maliyet + boyutlu müşteri siparişi
-- Canlı Supabase'de 20261213000001_prompt_management_permission.sql'den sonra bir kez çalıştırılmalıdır.
--
-- 1) Boyutlar: mevcut product_sizes tablosu (kind = 'FIGURE_HEIGHT'). Ekip panelden ekler/düzenler.
-- 2) figure_size_costs: her boyut × bitiş (boyasız/boyalı) için maliyet kalemleri (USD).
--    Boş alan = bilinmiyor (0 değil). Müşteriler bu tabloyu GÖREMEZ.
-- 3) Müşteri fiyatı yine client_price_rules'tadır: bir kural artık bir boyuta (ve bitişe)
--    bağlanabilir. Böylece fiyat yönetimi yetkisi ve müşteriye özel fiyat aynen geçerli.
-- 4) client_orders.size_id / finish: portalda boyut seçilerek verilen sipariş; fiyat
--    veritabanında boyut kuralından hesaplanır.

-- ───────────────────────────── Yardımcı ─────────────────────────────
create or replace function size_workspace(s uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select workspace_id from product_sizes where id = s;
$$;

-- ───────────────────────────── Boyut başına maliyet ─────────────────────────────
create table if not exists figure_size_costs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  size_id uuid not null references product_sizes(id) on delete cascade,
  finish text not null check (finish in ('UNPAINTED','PAINTED')),
  print_material text check (print_material in ('RESIN','PLA','MIXED')),
  material_cost numeric(10,2) check (material_cost >= 0),
  print_cost numeric(10,2) check (print_cost >= 0),
  prep_cost numeric(10,2) check (prep_cost >= 0),
  paint_cost numeric(10,2) check (paint_cost >= 0),
  packaging_cost numeric(10,2) check (packaging_cost >= 0),
  shipping_cost numeric(10,2) check (shipping_cost >= 0),
  other_cost numeric(10,2) check (other_cost >= 0),
  print_hours numeric(8,2) check (print_hours >= 0),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (size_id, finish),
  check (workspace_id = size_workspace(size_id)),
  -- Boyasız bitişte boyama maliyeti olmaz
  constraint figure_size_costs_unpainted_no_paint check (finish <> 'UNPAINTED' or paint_cost is null or paint_cost = 0)
);
create index if not exists figure_size_costs_ws_idx on figure_size_costs (workspace_id);
drop trigger if exists figure_size_costs_updated on figure_size_costs;
create trigger figure_size_costs_updated before update on figure_size_costs for each row execute function set_updated_at();

alter table figure_size_costs enable row level security;
drop policy if exists figure_size_costs_select on figure_size_costs;
drop policy if exists figure_size_costs_insert on figure_size_costs;
drop policy if exists figure_size_costs_update on figure_size_costs;
drop policy if exists figure_size_costs_delete on figure_size_costs;
create policy figure_size_costs_select on figure_size_costs for select using (is_workspace_member(workspace_id));
create policy figure_size_costs_insert on figure_size_costs for insert with check (can_write_workspace(workspace_id));
create policy figure_size_costs_update on figure_size_costs for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy figure_size_costs_delete on figure_size_costs for delete using (can_write_workspace(workspace_id));

-- Portal müşterisi, bağlı olduğu mağazanın etkin figür boylarını görebilir (sipariş formu için).
drop policy if exists product_sizes_client_select on product_sizes;
create policy product_sizes_client_select on product_sizes for select using (
  kind = 'FIGURE_HEIGHT' and active
  and exists (select 1 from client_users cu where cu.user_id = auth.uid() and cu.workspace_id = product_sizes.workspace_id)
);

-- ───────────────────────────── Boyuta bağlı fiyat kuralı ─────────────────────────────
alter table client_price_rules add column if not exists size_id uuid references product_sizes(id) on delete cascade;
alter table client_price_rules add column if not exists finish text;
alter table client_price_rules drop constraint if exists client_price_rules_finish_check;
alter table client_price_rules add constraint client_price_rules_finish_check check (finish is null or finish in ('UNPAINTED','PAINTED'));
alter table client_price_rules drop constraint if exists client_price_rules_size_ws_check;
alter table client_price_rules add constraint client_price_rules_size_ws_check check (size_id is null or workspace_id = size_workspace(size_id));
alter table client_price_rules drop constraint if exists client_price_rules_finish_needs_size;
alter table client_price_rules add constraint client_price_rules_finish_needs_size check (finish is null or size_id is not null);

-- "SKU veya anahtar kelime zorunlu" kuralı → "SKU, anahtar kelime veya boyut zorunlu".
do $$
declare c text;
begin
  for c in select conname from pg_constraint
           where conrelid = 'client_price_rules'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) ilike '%keyword%' and pg_get_constraintdef(oid) ilike '%sku%'
  loop
    execute format('alter table client_price_rules drop constraint %I', c);
  end loop;
end $$;
alter table client_price_rules add constraint client_price_rules_target_check check (
  nullif(trim(coalesce(sku, '')), '') is not null or nullif(trim(coalesce(keyword, '')), '') is not null or size_id is not null
);

alter table client_orders add column if not exists size_id uuid references product_sizes(id) on delete set null;
alter table client_orders add column if not exists finish text;
alter table client_orders drop constraint if exists client_orders_finish_check;
alter table client_orders add constraint client_orders_finish_check check (finish is null or finish in ('UNPAINTED','PAINTED'));
alter table client_orders drop constraint if exists client_orders_size_ws_check;
alter table client_orders add constraint client_orders_size_ws_check check (size_id is null or workspace_id = size_workspace(size_id));
create index if not exists client_orders_ws_status_idx on client_orders (workspace_id, status, created_at desc);

-- Eşleştirme (src/lib/domain/client-pricing.ts ile aynı sıra):
-- müşteriye özel > varsayılan, SKU > kelime > yalnız boyut, boyutlu > boyutsuz, bitişli > bitişsiz,
-- varyasyonlu > varyasyonsuz, uzun kelime > kısa, eski > yeni.
drop function if exists match_price_rule(uuid, uuid, text, text, text);
create or replace function match_price_rule(p_ws uuid, p_client uuid, p_sku text, p_item text, p_variations text, p_size uuid, p_finish text)
returns uuid language sql stable security definer set search_path = public as $$
  select r.id from client_price_rules r
  where r.workspace_id = p_ws and r.active and (r.client_id is null or r.client_id = p_client)
    and (
      (nullif(trim(r.sku), '') is not null and p_sku is not null and lower(trim(r.sku)) = lower(trim(p_sku)))
      or (nullif(trim(r.sku), '') is null and nullif(trim(r.keyword), '') is not null
          and p_item is not null and position(lower(trim(r.keyword)) in lower(p_item)) > 0)
      or (nullif(trim(r.sku), '') is null and nullif(trim(r.keyword), '') is null and r.size_id is not null)
    )
    and (r.size_id is null or r.size_id = p_size)
    and (r.finish is null or r.finish = p_finish)
    and (nullif(trim(r.variation_keyword), '') is null
         or (p_variations is not null and position(lower(trim(r.variation_keyword)) in lower(p_variations)) > 0))
  order by (r.client_id is not null) desc,
           (nullif(trim(r.sku), '') is not null) desc,
           (nullif(trim(r.keyword), '') is not null) desc,
           (r.size_id is not null) desc,
           (r.finish is not null) desc,
           (nullif(trim(r.variation_keyword), '') is not null) desc,
           length(coalesce(trim(r.keyword), '')) desc,
           r.created_at asc
  limit 1;
$$;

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
     where id = new.price_rule_id and active and workspace_id = new.workspace_id and (client_id is null or client_id = new.client_id)
       and (size_id is null or size_id = new.size_id) and (finish is null or finish = new.finish);
  end if;
  if rule.id is null then
    select * into rule from client_price_rules
     where id = match_price_rule(new.workspace_id, new.client_id, new.sku, new.item_name, new.variations, new.size_id, new.finish);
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
