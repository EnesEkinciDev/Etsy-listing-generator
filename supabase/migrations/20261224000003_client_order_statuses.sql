-- Craftspire — müşteri siparişine ara durumlar: boyanıyor, paketlendi, teslim edildi.
-- Canlı Supabase'de 20261210000001_team_and_client_portal.sql'den sonra, kod yayına alınmadan ÖNCE çalıştırılmalıdır.
-- Mevcut siparişler değişmez; yalnızca izin verilen durumlar genişler. Tekrar çalıştırılabilir.
alter table client_orders drop constraint if exists client_orders_status_check;
alter table client_orders add constraint client_orders_status_check
  check (status in ('RECEIVED','IN_PRODUCTION','PAINTING','PACKED','SHIPPED','DELIVERED','CANCELLED'));
