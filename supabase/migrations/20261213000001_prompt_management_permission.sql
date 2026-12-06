-- Vesper Fern Studio OS — "Prompt yönetimi" yetkisi
-- Canlı Supabase'de 20261212000001_price_permission_and_ai_prompts.sql'den sonra bir kez çalıştırılmalıdır.
--
-- AI promptlarını artık yalnızca sahip değil, sahibin Yönetim → Ekip ve yetkiler'den
-- "Prompt yönetimi" verdiği Düzenleyiciler de yazabilir. Okuma değişmez (her üye; AI üretimi için gerekli).

alter table workspace_members drop constraint if exists workspace_members_permissions_check;
alter table workspace_members add constraint workspace_members_permissions_check
  check (permissions <@ array['price-management','prompt-management']::text[]);

drop policy if exists ai_prompts_insert on ai_prompts;
drop policy if exists ai_prompts_update on ai_prompts;
drop policy if exists ai_prompts_delete on ai_prompts;
create policy ai_prompts_insert on ai_prompts for insert
  with check (has_permission(workspace_id, 'prompt-management'));
create policy ai_prompts_update on ai_prompts for update
  using (has_permission(workspace_id, 'prompt-management'))
  with check (has_permission(workspace_id, 'prompt-management'));
create policy ai_prompts_delete on ai_prompts for delete
  using (has_permission(workspace_id, 'prompt-management'));
