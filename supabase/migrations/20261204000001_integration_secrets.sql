-- Panelden girilen entegrasyon anahtarları (Claude API, Etsy, Pinterest, ...).
-- Değerler uygulama sunucusunda AES-256-GCM ile şifrelenir; burada yalnızca
-- şifreli metin ve maskeli gösterim (hint, ör. "••••abcd") tutulur.
-- RLS açık ve HİÇBİR politika yok: anon/authenticated rolleri satırları göremez
-- ve değiştiremez. Erişim yalnızca sunucudaki service_role istemcisiyle olur;
-- sahiplik (OWNER) kontrolü uygulama katmanında is_workspace_owner() ile yapılır.
create table integration_secrets (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null check (name ~ '^[A-Z][A-Z0-9_]{1,63}$'),
  ciphertext text not null check (ciphertext like 'v1.%'),
  hint text not null,
  updated_at timestamptz not null default now(),
  updated_by text,
  primary key (workspace_id, name)
);

alter table integration_secrets enable row level security;
revoke all on integration_secrets from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then execute 'revoke all on integration_secrets from anon'; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then execute 'revoke all on integration_secrets from authenticated'; end if;
end $$;
