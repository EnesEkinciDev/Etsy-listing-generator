-- Vesper Fern Studio OS — Faz 2/3: araştırma, fırsat motoru ve üretim kataloğu
-- Bu dosya canlı Supabase'de SQL Editor'den (veya MCP ile) bir kez çalıştırılmalıdır.

-- Fırsat → ürün bağlantısı (ürüne dönüştürülen fırsat izlenebilir kalır)
alter table product_opportunities add column if not exists product_id uuid references products(id) on delete set null;
create index if not exists product_opportunities_product_idx on product_opportunities (product_id);
alter table product_opportunities drop constraint if exists product_opportunities_status_check;
alter table product_opportunities add constraint product_opportunities_status_check
  check (status in ('OPEN','CONVERTED','REJECTED','ARCHIVED'));

-- Üretim kataloğu: doğrulama durumu ve not. Doğrulandı demek için tarih + kaynak zorunlu.
alter table supplier_catalog add column if not exists verification verification_status not null default 'UNVERIFIED';
alter table supplier_catalog add column if not exists notes text;
alter table supplier_catalog drop constraint if exists supplier_catalog_verified_requires_source;
alter table supplier_catalog add constraint supplier_catalog_verified_requires_source
  check (verification <> 'VERIFIED' or (last_verified_at is not null and verification_source is not null));
create index if not exists supplier_catalog_lookup_idx on supplier_catalog (workspace_id, product_type, valid_from desc);

-- Veri kaynağı silinince kanıtlar korunur, yalnızca kaynak bağlantısı boşalır
alter table market_research drop constraint if exists market_research_data_source_id_fkey;
alter table market_research add constraint market_research_data_source_id_fkey
  foreign key (data_source_id) references data_sources(id) on delete set null;
alter table keyword_metrics drop constraint if exists keyword_metrics_data_source_id_fkey;
alter table keyword_metrics add constraint keyword_metrics_data_source_id_fkey
  foreign key (data_source_id) references data_sources(id) on delete set null;
alter table competitor_snapshots drop constraint if exists competitor_snapshots_data_source_id_fkey;
alter table competitor_snapshots add constraint competitor_snapshots_data_source_id_fkey
  foreign key (data_source_id) references data_sources(id) on delete set null;

-- Kalite kontrol: sonuç sorguları için indeks + değer kısıtları
create index if not exists qc_results_product_idx on quality_control_results (product_id, checked_at desc);
alter table quality_control_results drop constraint if exists quality_control_results_check_type_check;
alter table quality_control_results add constraint quality_control_results_check_type_check
  check (check_type in ('PRINT','MOCKUP','LISTING','COMMERCIAL'));
alter table quality_control_results drop constraint if exists quality_control_results_severity_check;
alter table quality_control_results add constraint quality_control_results_severity_check
  check (severity is null or severity in ('INFO','WARN','SEVERE'));

-- Tasarım versiyonu durumları
alter table design_versions drop constraint if exists design_versions_status_check;
alter table design_versions add constraint design_versions_status_check
  check (status in ('DRAFT','PROMPT_READY','GENERATED','APPROVED','REJECTED'));

-- Pazar kanıtı: her gözlemde sayısal değer ya da metin olmalı (boş kanıt kaydı yok)
alter table market_research drop constraint if exists market_research_value_present;
alter table market_research add constraint market_research_value_present
  check (metric_value is not null or metric_text is not null);
