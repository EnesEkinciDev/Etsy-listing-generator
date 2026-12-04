-- Vesper Fern Studio OS — Row Level Security (Faz 1)
-- Model: her satır bir workspace'e aittir. Üyeler okur; OWNER/EDITOR yazar.
-- service_role (sunucu tarafı worker'lar) RLS'i bypass eder; anahtarı asla frontend'e verilmez.

create or replace function is_workspace_member(ws uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspace_members m where m.workspace_id = ws and m.user_id = auth.uid());
$$;

create or replace function can_write_workspace(ws uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspace_members m
                 where m.workspace_id = ws and m.user_id = auth.uid() and m.role in ('OWNER','EDITOR'));
$$;

create or replace function is_workspace_owner(ws uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspace_members m
                 where m.workspace_id = ws and m.user_id = auth.uid() and m.role = 'OWNER');
$$;

-- Yeni auth kullanıcısı için profil satırı
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into users (id, display_name) values (new.id, coalesce(new.raw_user_meta_data->>'name', new.email))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

alter table workspaces enable row level security;
create policy workspaces_select on workspaces for select using (is_workspace_member(id));
create policy workspaces_update on workspaces for update using (is_workspace_owner(id));

alter table users enable row level security;
create policy users_self on users for select using (id = auth.uid());
create policy users_self_update on users for update using (id = auth.uid());

alter table workspace_members enable row level security;
create policy members_select on workspace_members for select using (is_workspace_member(workspace_id));
create policy members_owner_write on workspace_members for all
  using (is_workspace_owner(workspace_id)) with check (is_workspace_owner(workspace_id));

alter table brand_settings enable row level security;
create policy brand_select on brand_settings for select using (is_workspace_member(workspace_id));
create policy brand_write on brand_settings for all
  using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));

alter table integrations enable row level security;
create policy integrations_select on integrations for select using (is_workspace_member(workspace_id));
create policy integrations_insert on integrations for insert with check (can_write_workspace(workspace_id));
create policy integrations_update on integrations for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy integrations_delete on integrations for delete using (can_write_workspace(workspace_id));

alter table data_sources enable row level security;
create policy data_sources_select on data_sources for select using (is_workspace_member(workspace_id));
create policy data_sources_insert on data_sources for insert with check (can_write_workspace(workspace_id));
create policy data_sources_update on data_sources for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy data_sources_delete on data_sources for delete using (can_write_workspace(workspace_id));

alter table market_research enable row level security;
create policy market_research_select on market_research for select using (is_workspace_member(workspace_id));
create policy market_research_insert on market_research for insert with check (can_write_workspace(workspace_id));
create policy market_research_update on market_research for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy market_research_delete on market_research for delete using (can_write_workspace(workspace_id));

alter table competitors enable row level security;
create policy competitors_select on competitors for select using (is_workspace_member(workspace_id));
create policy competitors_insert on competitors for insert with check (can_write_workspace(workspace_id));
create policy competitors_update on competitors for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy competitors_delete on competitors for delete using (can_write_workspace(workspace_id));

alter table competitor_listings enable row level security;
create policy competitor_listings_select on competitor_listings for select using (is_workspace_member(workspace_id));
create policy competitor_listings_insert on competitor_listings for insert with check (can_write_workspace(workspace_id));
create policy competitor_listings_update on competitor_listings for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy competitor_listings_delete on competitor_listings for delete using (can_write_workspace(workspace_id));

alter table competitor_snapshots enable row level security;
create policy competitor_snapshots_select on competitor_snapshots for select using (is_workspace_member(workspace_id));
create policy competitor_snapshots_insert on competitor_snapshots for insert with check (can_write_workspace(workspace_id));
create policy competitor_snapshots_update on competitor_snapshots for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy competitor_snapshots_delete on competitor_snapshots for delete using (can_write_workspace(workspace_id));

alter table keywords enable row level security;
create policy keywords_select on keywords for select using (is_workspace_member(workspace_id));
create policy keywords_insert on keywords for insert with check (can_write_workspace(workspace_id));
create policy keywords_update on keywords for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy keywords_delete on keywords for delete using (can_write_workspace(workspace_id));

alter table keyword_metrics enable row level security;
create policy keyword_metrics_select on keyword_metrics for select using (is_workspace_member(workspace_id));
create policy keyword_metrics_insert on keyword_metrics for insert with check (can_write_workspace(workspace_id));
create policy keyword_metrics_update on keyword_metrics for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy keyword_metrics_delete on keyword_metrics for delete using (can_write_workspace(workspace_id));

alter table pinterest_trends enable row level security;
create policy pinterest_trends_select on pinterest_trends for select using (is_workspace_member(workspace_id));
create policy pinterest_trends_insert on pinterest_trends for insert with check (can_write_workspace(workspace_id));
create policy pinterest_trends_update on pinterest_trends for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy pinterest_trends_delete on pinterest_trends for delete using (can_write_workspace(workspace_id));

alter table product_opportunities enable row level security;
create policy product_opportunities_select on product_opportunities for select using (is_workspace_member(workspace_id));
create policy product_opportunities_insert on product_opportunities for insert with check (can_write_workspace(workspace_id));
create policy product_opportunities_update on product_opportunities for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy product_opportunities_delete on product_opportunities for delete using (can_write_workspace(workspace_id));

alter table opportunity_scores enable row level security;
create policy opportunity_scores_select on opportunity_scores for select using (is_workspace_member(workspace_id));
create policy opportunity_scores_insert on opportunity_scores for insert with check (can_write_workspace(workspace_id));
create policy opportunity_scores_update on opportunity_scores for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy opportunity_scores_delete on opportunity_scores for delete using (can_write_workspace(workspace_id));

alter table collections enable row level security;
create policy collections_select on collections for select using (is_workspace_member(workspace_id));
create policy collections_insert on collections for insert with check (can_write_workspace(workspace_id));
create policy collections_update on collections for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy collections_delete on collections for delete using (can_write_workspace(workspace_id));

alter table color_palettes enable row level security;
create policy color_palettes_select on color_palettes for select using (is_workspace_member(workspace_id));
create policy color_palettes_insert on color_palettes for insert with check (can_write_workspace(workspace_id));
create policy color_palettes_update on color_palettes for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy color_palettes_delete on color_palettes for delete using (can_write_workspace(workspace_id));

alter table products enable row level security;
create policy products_select on products for select using (is_workspace_member(workspace_id));
create policy products_insert on products for insert with check (can_write_workspace(workspace_id));
create policy products_update on products for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy products_delete on products for delete using (can_write_workspace(workspace_id));

alter table design_versions enable row level security;
create policy design_versions_select on design_versions for select using (is_workspace_member(workspace_id));
create policy design_versions_insert on design_versions for insert with check (can_write_workspace(workspace_id));
create policy design_versions_update on design_versions for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy design_versions_delete on design_versions for delete using (can_write_workspace(workspace_id));

alter table artwork_assets enable row level security;
create policy artwork_assets_select on artwork_assets for select using (is_workspace_member(workspace_id));
create policy artwork_assets_insert on artwork_assets for insert with check (can_write_workspace(workspace_id));
create policy artwork_assets_update on artwork_assets for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy artwork_assets_delete on artwork_assets for delete using (can_write_workspace(workspace_id));

alter table materials enable row level security;
create policy materials_select on materials for select using (is_workspace_member(workspace_id));
create policy materials_insert on materials for insert with check (can_write_workspace(workspace_id));
create policy materials_update on materials for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy materials_delete on materials for delete using (can_write_workspace(workspace_id));

alter table product_sizes enable row level security;
create policy product_sizes_select on product_sizes for select using (is_workspace_member(workspace_id));
create policy product_sizes_insert on product_sizes for insert with check (can_write_workspace(workspace_id));
create policy product_sizes_update on product_sizes for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy product_sizes_delete on product_sizes for delete using (can_write_workspace(workspace_id));

alter table supplier_catalog enable row level security;
create policy supplier_catalog_select on supplier_catalog for select using (is_workspace_member(workspace_id));
create policy supplier_catalog_insert on supplier_catalog for insert with check (can_write_workspace(workspace_id));
create policy supplier_catalog_update on supplier_catalog for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy supplier_catalog_delete on supplier_catalog for delete using (can_write_workspace(workspace_id));

alter table production_specifications enable row level security;
create policy production_specifications_select on production_specifications for select using (is_workspace_member(workspace_id));
create policy production_specifications_insert on production_specifications for insert with check (can_write_workspace(workspace_id));
create policy production_specifications_update on production_specifications for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy production_specifications_delete on production_specifications for delete using (can_write_workspace(workspace_id));

alter table product_variants enable row level security;
create policy product_variants_select on product_variants for select using (is_workspace_member(workspace_id));
create policy product_variants_insert on product_variants for insert with check (can_write_workspace(workspace_id));
create policy product_variants_update on product_variants for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy product_variants_delete on product_variants for delete using (can_write_workspace(workspace_id));

alter table mockup_templates enable row level security;
create policy mockup_templates_select on mockup_templates for select using (is_workspace_member(workspace_id));
create policy mockup_templates_insert on mockup_templates for insert with check (can_write_workspace(workspace_id));
create policy mockup_templates_update on mockup_templates for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy mockup_templates_delete on mockup_templates for delete using (can_write_workspace(workspace_id));

alter table mockup_jobs enable row level security;
create policy mockup_jobs_select on mockup_jobs for select using (is_workspace_member(workspace_id));
create policy mockup_jobs_insert on mockup_jobs for insert with check (can_write_workspace(workspace_id));
create policy mockup_jobs_update on mockup_jobs for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy mockup_jobs_delete on mockup_jobs for delete using (can_write_workspace(workspace_id));

alter table mockup_assets enable row level security;
create policy mockup_assets_select on mockup_assets for select using (is_workspace_member(workspace_id));
create policy mockup_assets_insert on mockup_assets for insert with check (can_write_workspace(workspace_id));
create policy mockup_assets_update on mockup_assets for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy mockup_assets_delete on mockup_assets for delete using (can_write_workspace(workspace_id));

alter table quality_control_results enable row level security;
create policy quality_control_results_select on quality_control_results for select using (is_workspace_member(workspace_id));
create policy quality_control_results_insert on quality_control_results for insert with check (can_write_workspace(workspace_id));
create policy quality_control_results_update on quality_control_results for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy quality_control_results_delete on quality_control_results for delete using (can_write_workspace(workspace_id));

alter table etsy_listings enable row level security;
create policy etsy_listings_select on etsy_listings for select using (is_workspace_member(workspace_id));
create policy etsy_listings_insert on etsy_listings for insert with check (can_write_workspace(workspace_id));
create policy etsy_listings_update on etsy_listings for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy etsy_listings_delete on etsy_listings for delete using (can_write_workspace(workspace_id));

alter table listing_versions enable row level security;
create policy listing_versions_select on listing_versions for select using (is_workspace_member(workspace_id));
create policy listing_versions_insert on listing_versions for insert with check (can_write_workspace(workspace_id));
create policy listing_versions_update on listing_versions for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy listing_versions_delete on listing_versions for delete using (can_write_workspace(workspace_id));

alter table listing_tags enable row level security;
create policy listing_tags_select on listing_tags for select using (is_workspace_member(workspace_id));
create policy listing_tags_insert on listing_tags for insert with check (can_write_workspace(workspace_id));
create policy listing_tags_update on listing_tags for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy listing_tags_delete on listing_tags for delete using (can_write_workspace(workspace_id));

alter table fee_schedules enable row level security;
create policy fee_schedules_select on fee_schedules for select using (is_workspace_member(workspace_id));
create policy fee_schedules_insert on fee_schedules for insert with check (can_write_workspace(workspace_id));
create policy fee_schedules_update on fee_schedules for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy fee_schedules_delete on fee_schedules for delete using (can_write_workspace(workspace_id));

alter table pricing_calculations enable row level security;
create policy pricing_calculations_select on pricing_calculations for select using (is_workspace_member(workspace_id));
create policy pricing_calculations_insert on pricing_calculations for insert with check (can_write_workspace(workspace_id));
create policy pricing_calculations_update on pricing_calculations for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy pricing_calculations_delete on pricing_calculations for delete using (can_write_workspace(workspace_id));

alter table marketing_campaigns enable row level security;
create policy marketing_campaigns_select on marketing_campaigns for select using (is_workspace_member(workspace_id));
create policy marketing_campaigns_insert on marketing_campaigns for insert with check (can_write_workspace(workspace_id));
create policy marketing_campaigns_update on marketing_campaigns for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy marketing_campaigns_delete on marketing_campaigns for delete using (can_write_workspace(workspace_id));

alter table pinterest_content enable row level security;
create policy pinterest_content_select on pinterest_content for select using (is_workspace_member(workspace_id));
create policy pinterest_content_insert on pinterest_content for insert with check (can_write_workspace(workspace_id));
create policy pinterest_content_update on pinterest_content for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy pinterest_content_delete on pinterest_content for delete using (can_write_workspace(workspace_id));

alter table orders enable row level security;
create policy orders_select on orders for select using (is_workspace_member(workspace_id));
create policy orders_insert on orders for insert with check (can_write_workspace(workspace_id));
create policy orders_update on orders for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy orders_delete on orders for delete using (can_write_workspace(workspace_id));

alter table order_items enable row level security;
create policy order_items_select on order_items for select using (is_workspace_member(workspace_id));
create policy order_items_insert on order_items for insert with check (can_write_workspace(workspace_id));
create policy order_items_update on order_items for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy order_items_delete on order_items for delete using (can_write_workspace(workspace_id));

alter table daily_product_metrics enable row level security;
create policy daily_product_metrics_select on daily_product_metrics for select using (is_workspace_member(workspace_id));
create policy daily_product_metrics_insert on daily_product_metrics for insert with check (can_write_workspace(workspace_id));
create policy daily_product_metrics_update on daily_product_metrics for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy daily_product_metrics_delete on daily_product_metrics for delete using (can_write_workspace(workspace_id));

alter table experiments enable row level security;
create policy experiments_select on experiments for select using (is_workspace_member(workspace_id));
create policy experiments_insert on experiments for insert with check (can_write_workspace(workspace_id));
create policy experiments_update on experiments for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy experiments_delete on experiments for delete using (can_write_workspace(workspace_id));

alter table optimization_recommendations enable row level security;
create policy optimization_recommendations_select on optimization_recommendations for select using (is_workspace_member(workspace_id));
create policy optimization_recommendations_insert on optimization_recommendations for insert with check (can_write_workspace(workspace_id));
create policy optimization_recommendations_update on optimization_recommendations for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy optimization_recommendations_delete on optimization_recommendations for delete using (can_write_workspace(workspace_id));

alter table ai_agent_runs enable row level security;
create policy ai_agent_runs_select on ai_agent_runs for select using (is_workspace_member(workspace_id));
create policy ai_agent_runs_insert on ai_agent_runs for insert with check (can_write_workspace(workspace_id));
create policy ai_agent_runs_update on ai_agent_runs for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy ai_agent_runs_delete on ai_agent_runs for delete using (can_write_workspace(workspace_id));

alter table automation_jobs enable row level security;
create policy automation_jobs_select on automation_jobs for select using (is_workspace_member(workspace_id));
create policy automation_jobs_insert on automation_jobs for insert with check (can_write_workspace(workspace_id));
create policy automation_jobs_update on automation_jobs for update using (can_write_workspace(workspace_id)) with check (can_write_workspace(workspace_id));
create policy automation_jobs_delete on automation_jobs for delete using (can_write_workspace(workspace_id));

alter table activity_logs enable row level security;
create policy activity_logs_select on activity_logs for select using (is_workspace_member(workspace_id));
create policy activity_logs_insert on activity_logs for insert with check (can_write_workspace(workspace_id));

-- Storage: 'artwork' ve 'mockups' bucket'ları özel; yol öneki workspace_id'dir: <workspace_id>/...
insert into storage.buckets (id, name, public) values ('artwork','artwork',false), ('mockups','mockups',false)
  on conflict (id) do nothing;

create policy storage_read on storage.objects for select
  using (bucket_id in ('artwork','mockups') and is_workspace_member(((storage.foldername(name))[1])::uuid));
create policy storage_insert on storage.objects for insert
  with check (bucket_id in ('artwork','mockups') and can_write_workspace(((storage.foldername(name))[1])::uuid));
-- Güncelleme/silme politikası yok: yüklenen dosyalar overwrite edilemez (ORIGINAL kilidi).

-- ───────────────────────────── RPC yardımcıları ─────────────────────────────
-- SKU üretimi: VF-0001, VF-0002 ... (yalnızca yazma yetkili üyeler)
create or replace function next_product_sku(ws uuid) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not can_write_workspace(ws) then raise exception 'yetkisiz'; end if;
  return 'VF-' || lpad(nextval('product_sku_seq')::text, 4, '0');
end $$;

-- İlk kurulum: oturum açmış kullanıcı için workspace oluşturur ve OWNER yapar.
create or replace function create_workspace(p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare ws uuid;
begin
  if auth.uid() is null then raise exception 'oturum gerekli'; end if;
  insert into users (id) values (auth.uid()) on conflict (id) do nothing;
  insert into workspaces (name) values (p_name) returning id into ws;
  insert into workspace_members (workspace_id, user_id, role) values (ws, auth.uid(), 'OWNER');
  return ws;
end $$;
