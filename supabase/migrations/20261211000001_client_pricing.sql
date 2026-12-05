-- Vesper Fern Studio OS — müşteri fiyat listesi ve siparişte ödenecek tutar
-- Canlı Supabase'de 20261210000001_team_and_client_portal.sql'den sonra bir kez çalıştırılmalıdır.
--
-- Fiyatları ekip belirler. Kural: SKU eşleşmesi ya da ürün adında anahtar kelime
-- (+ isteğe bağlı varyasyon kelimesi). client_id NULL = tüm müşteriler için varsayılan.
-- Sipariş eklenirken fiyat VERİTABANINDA hesaplanır; müşteri tutarı değiştiremez.
-- Eşleşen kural yoksa tutar NULL kalır ("fiyat bekleniyor"), 0 yazılmaz.

create table if not exists client_price_rules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  client_id uuid references figure_clients(id) on delete cascade,
  label text not null check (length(trim(label)) >= 2),
  sku text,
  keyword text,
  variation_keyword text,
  unit_price numeric(12,2) not null check (unit_price >= 0),
  currency text not null default 'USD',
  active boolean not null default true,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (nullif(trim(coalesce(sku, '')), '') is not null or nullif(trim(coalesce(keyword, '')), '') is not null),
  check (client_id is null or workspace_id = client_workspace(client_id))
);
create index if not exists client_price_rules_ws_idx on client_price_rules (workspace_id, client_id);
create trigger client_price_rules_updated before update on client_price_rules for each row execute function set_updated_at();

alter table client_orders add column if not exists unit_price numeric(12,2) check (unit_price is null or unit_price >= 0);
alter table client_orders add column if not exists amount_due numeric(12,2) check (amount_due is null or amount_due >= 0);
alter table client_orders add column if not exists price_rule_id uuid references client_price_rules(id) on delete set null;
alter table client_orders add column if not exists price_manual boolean not null default false;

-- Bir sipariş satırı için geçerli kural (src/lib/domain/client-pricing.ts ile aynı sıra):
-- müşteriye özel > varsayılan, SKU > anahtar kelime, varyasyonlu > varyasyonsuz, uzun kelime > kısa, eski > yeni.
create or replace function match_price_rule(p_ws uuid, p_client uuid, p_sku text, p_item text, p_variations text)
returns uuid language sql stable security definer set search_path = public as $$
  select r.id from client_price_rules r
  where r.workspace_id = p_ws and r.active and (r.client_id is null or r.client_id = p_client)
    and (
      (nullif(trim(r.sku), '') is not null and p_sku is not null and lower(trim(r.sku)) = lower(trim(p_sku)))
      or (nullif(trim(r.sku), '') is null and p_item is not null and position(lower(trim(r.keyword)) in lower(p_item)) > 0)
    )
    and (nullif(trim(r.variation_keyword), '') is null
         or (p_variations is not null and position(lower(trim(r.variation_keyword)) in lower(p_variations)) > 0))
  order by (r.client_id is not null) desc,
           (nullif(trim(r.sku), '') is not null) desc,
           (nullif(trim(r.variation_keyword), '') is not null) desc,
           length(coalesce(trim(r.keyword), '')) desc,
           r.created_at asc
  limit 1;
$$;

-- Ekleme anında fiyatlandır. Seçilen kural (price_rule_id) bu müşteri için geçerliyse o kullanılır.
create or replace function price_client_order() returns trigger
language plpgsql security definer set search_path = public as $$
declare rule client_price_rules;
begin
  if new.price_manual and (auth.uid() is null or can_write_clients(new.workspace_id)) then return new; end if;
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
-- Ad sırası: client_orders_protect'ten sonra çalışsın (tetikleyiciler ada göre sıralanır).
drop trigger if exists client_orders_zprice on client_orders;
create trigger client_orders_zprice before insert on client_orders for each row execute function price_client_order();

-- Müşteri tutar alanlarını güncelleyemez (zaten update politikası yok); ekip güncellemesinde
-- elle tutar girilmediyse fiyat alanları uygulama tarafından yeniden hesaplanır.

alter table client_price_rules enable row level security;
create policy client_price_rules_select on client_price_rules for select using (
  can_read_clients(workspace_id)
  or (active and client_id is not null and is_client_user(client_id))
  or (active and client_id is null and exists (select 1 from client_users cu where cu.user_id = auth.uid() and cu.workspace_id = client_price_rules.workspace_id))
);
create policy client_price_rules_insert on client_price_rules for insert with check (can_write_clients(workspace_id));
create policy client_price_rules_update on client_price_rules for update using (can_write_clients(workspace_id)) with check (can_write_clients(workspace_id));
create policy client_price_rules_delete on client_price_rules for delete using (can_write_clients(workspace_id));
