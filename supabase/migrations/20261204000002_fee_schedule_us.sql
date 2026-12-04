-- ABD satıcı ücret ayrıntıları: Offsite Ads sipariş başı üst sınırı ve ödeme işlem
-- ücretinin alıcıdan tahsil edilen satış vergisini kapsayıp kapsamadığı.
alter table fee_schedules
  add column offsite_ads_cap numeric(10,2) check (offsite_ads_cap is null or offsite_ads_cap >= 0),
  add column processing_includes_sales_tax boolean not null default false;

-- Mevcut ABD tabloları: Etsy ABD politikası (5 Eki 2026) — $100 sınır, vergi dahil işlem ücreti.
update fee_schedules set offsite_ads_cap = 100, processing_includes_sales_tax = true where shop_country = 'US';
