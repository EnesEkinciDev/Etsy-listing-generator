-- Craftspire — boy × bitiş başına Etsy satış fiyatı ve alıcıdan alınan kargo.
-- Canlı Supabase'de 20261214000001_figure_sizes_and_client_orders.sql'den sonra bir kez çalıştırılmalıdır.
-- (20261224000001 ile sırası önemsizdir.)
--
-- figure_size_costs zaten üretim, işçilik, ambalaj ve kargo giderlerini tutuyor. Bu iki sütunla
-- aynı satır mağazanın varsayılan fiyatını da taşır; figür ürününde boş bırakılan değer buradan gelir.
-- Boş = bilinmiyor (0 değil). Müşteriler bu tabloyu göremez (mevcut RLS geçerli).
alter table figure_size_costs add column if not exists sale_price numeric(10,2) check (sale_price >= 0);
alter table figure_size_costs add column if not exists shipping_charged numeric(10,2) check (shipping_charged >= 0);
