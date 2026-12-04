-- Vesper Fern Studio OS — Faz 5: Listing & SEO Studio, galeri planı
-- Bu dosya canlı Supabase'de SQL Editor'den (veya MCP ile) bir kez çalıştırılmalıdır.
-- Yalnızca etsy_listings / listing_versions tablolarına dokunur.

-- Etiketler sürüm satırında dizi olarak tutulur; Etsy kuralı DB'de de korunur (13 × 20 karakter)
create or replace function listing_tags_valid(tags text[]) returns boolean
language sql immutable as $$
  select coalesce(cardinality(tags), 0) <= 13
     and not exists (select 1 from unnest(tags) t where char_length(t) < 1 or char_length(t) > 20)
$$;

alter table listing_versions add column if not exists tags text[] not null default '{}';
alter table listing_versions add column if not exists status text not null default 'DRAFT';
alter table listing_versions add column if not exists category text;
alter table listing_versions add column if not exists variations jsonb not null default '[]';
alter table listing_versions add column if not exists pinterest jsonb not null default '[]';
alter table listing_versions add column if not exists seo_strategy jsonb not null default '[]';
alter table listing_versions add column if not exists differentiation jsonb not null default '[]';
alter table listing_versions add column if not exists personalization text;
alter table listing_versions add column if not exists generator text not null default 'rules-v1';
alter table listing_versions add column if not exists approved_at timestamptz;
alter table listing_versions drop constraint if exists listing_versions_tags_check;
alter table listing_versions add constraint listing_versions_tags_check check (listing_tags_valid(tags));
alter table listing_versions drop constraint if exists listing_versions_status_check;
alter table listing_versions add constraint listing_versions_status_check check (status in ('DRAFT','VALIDATED','APPROVED'));
alter table listing_versions drop constraint if exists listing_versions_title_check;
alter table listing_versions add constraint listing_versions_title_check check (char_length(title) between 1 and 140);
-- Onaylı sürüm geçerli bir doğrulama raporu taşımalı
alter table listing_versions drop constraint if exists listing_versions_approved_valid;
alter table listing_versions add constraint listing_versions_approved_valid
  check (status <> 'APPROVED' or (approved_at is not null and (validation_report->>'valid')::boolean is true));

-- Ürün başına bir ilan kaydı; durum değerleri kısıtlı
create unique index if not exists etsy_listings_product_uidx on etsy_listings (workspace_id, product_id);
alter table etsy_listings drop constraint if exists etsy_listings_state_check;
alter table etsy_listings add constraint etsy_listings_state_check check (state in ('LOCAL_DRAFT','ETSY_DRAFT','ACTIVE','INACTIVE'));
-- Yayın (ACTIVE) kullanıcı onayı olmadan kaydedilemez
alter table etsy_listings drop constraint if exists etsy_listings_published_requires_user;
alter table etsy_listings add constraint etsy_listings_published_requires_user
  check (state <> 'ACTIVE' or (published_by is not null and published_at is not null));
