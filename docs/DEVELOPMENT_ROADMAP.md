# Geliştirme Yol Haritası

Geliştirme planının tamamlanması yazılımın tamamlanması değildir. Bir faz; çalışan özellik + otomatik test + faz raporu ile kapanır.

| Faz | Kapsam | Durum |
| --- | --- | --- |
| 1 Foundation | Mimari, DB, auth, dashboard, marka ayarları, ürün yönetimi, depolama, entegrasyon ayarları | **Tamamlandı (yerel mod); Supabase canlı testi bekliyor** |
| 2 Market Intelligence | Etsy veri adapter'ı, rakip araştırması, keyword, Pinterest, fırsat skoru UI, kanıt takibi | Sırada |
| 3 Design Studio | Brief, prompt motoru, AI görsel sağlayıcı, versiyonlama, seamless önizleme, Print QC (Python worker) | Planlandı |
| 4 Mockup Engine | Bkz. MOCKUP_ENGINE_SPEC.md | Planlandı |
| 5 Listing & Production | SEO üretimi, doğrulama, galeri, malzeme/ölçü yönetimi, Printseekers kataloğu, export paketi | Planlandı |
| 6 Marketing | Pinterest içerik, takvim, Make.com, yayın akışı, UTM | Planlandı |
| 7 Sales Intelligence | Satış importu, ürün metrikleri, kârlılık, kazananlar, optimizasyon, tahmin, deneyler | Planlandı |
| 8 Automation & Scaling | Günlük/haftalık/aylık akışlar, agent orkestrasyonu, öğrenme, maliyet izleme, bildirimler | Planlandı |

## MVP kabul kriterleri

| # | Kriter | Faz 1 durumu | Kanıt |
| --- | --- | --- | --- |
| 1 | Opportunity score doğru hesaplanıyor | ✓ | `tests/unit/scoring.test.ts` |
| 2 | Eksik veri sıfır kabul edilmiyor | ✓ | scoring + metrics testleri, e2e “Veri yok” |
| 3 | Tahmini ve gerçek veri ayrılıyor | ✓ şema/metrikler | `is_estimate`, `origin`; demo ayrımı e2e |
| 4 | Etsy tag uzunluğu doğrulanıyor | ✓ | `etsy-validation.test.ts`, DB check |
| 5 | Her varyasyon ayrı fiyatlandırılıyor | ✓ | `pricing.test.ts`, e2e fiyat sekmesi |
| 6 | Negatif katkı kârı tespit ediliyor | ✓ | pricing testi + e2e |
| 7 | Orijinal artwork değiştirilmiyor | ✓ | DB tetikleyici testi, storage testi, e2e SHA-256 |
| 8 | Seamless repeat doğru döşeniyor | Faz 3–4 | — |
| 9 | Mural esnetilmiyor | Kısmen (oran kontrolü) | `print-resolution` testi; compositing Faz 4 |
| 10 | Perspective transform doğru | Faz 4 | — |
| 11 | Wall mask dışına desen taşmıyor | Faz 4 | — |
| 12 | Mobilya önüne desen uygulanmıyor | Faz 4 | — |
| 13 | Fiziksel ölçek doğru hesaplanıyor | ✓ DPI/piksel | `print-resolution` testi |
| 14 | Mockup export boyutları doğru | Faz 4 | — |
| 15 | API hatalarında kullanıcı bilgilendiriliyor | Kısmen | Form hata durumları; entegrasyonlar Faz 2+ |
| 16 | Failed job yeniden çalıştırılabiliyor | Şema hazır | `automation_jobs.attempts/max_attempts`; Faz 8 |
| 17 | İzinsiz ilan yayımlanmıyor | ✓ | e2e onay kontrolü; API yayın yolu yok |
| 18 | İzinsiz reklam harcaması değişmiyor | ✓ şema | `budget_approved_by`; reklam entegrasyonu yok |
| 19 | API secrets frontend'de görünmüyor | ✓ | e2e HTML/JS taraması |
| 20 | Onaysız üretim iddiası listing'e girmiyor | ✓ motor | `findUnverifiedClaims` testi; listing Faz 5 |

---

## Faz 1 raporu — 2026-12-03

### Tamamlanan özellikler
- Next.js 16 + TS + Tailwind 4 uygulaması; marka paletiyle Türkçe panel ve 12 maddelik sol navigasyon.
- Kimlik doğrulama: Supabase Auth (e-posta/şifre) veya yerel tek yönetici modu; Next 16 `proxy.ts`.
- Veri katmanı: `Repository` arayüzü; yerel JSON ve Supabase uygulamaları.
- Supabase şeması: 44 tablo, enum'lar, kısıtlar, tetikleyiciler, RLS, storage politikaları, SKU ve workspace RPC'leri.
- Executive Dashboard: bugün/7/30/90 gün tam boy ve numune siparişleri, ciro, katkı kârı, AOV, ziyaret, CR, reklam, ROAS, hedef farkı, 30 günlük grafik + 7 günlük hareketli ortalama, kural tabanlı “Bugünün işleri”.
- Ürün yönetimi: liste (arama, durum/tip/koleksiyon filtresi, sıralama, CSV export), oluşturma, düzenleme, yaşam döngüsü durumu (READY_TO_PUBLISH kapısı, PUBLISHED/SCALING onayı), varyasyonlar, varyasyon bazlı kârlılık, aktivite kaydı.
- Artwork deposu: ORIGINAL yükleme, SHA-256, piksel boyutu, etkin DPI, tekrar yükleme engeli, yetkili dosya servisi.
- Fiyat motoru ve bağımsız hesaplayıcı.
- CSV içe aktarma: siparişler ve günlük mağaza metrikleri (tamamı-ya-da-hiç doğrulama, tekrar engeli).
- Ayarlar: marka & hedefler, çalışma hedefleri doğrulaması, Etsy ücret tablosu, malzemeler + belgeli iddialar, ölçüler, entegrasyon durumu.
- Açıkça etiketli DEMO veri üretimi/silme.

- Entegrasyon anahtarları için panel alanları (2026-12-04): Claude, Etsy (keystring, shared secret, shop ID), OpenAI, görsel sağlayıcı, Pinterest, Make, Printseekers, görsel worker. Şifreli saklama, maskeleme, silme; eksik anahtarda modüller “Anahtar girilmedi” gösterir.

- Etsy ABD satıcı ücretleri (2026-12-04): $0.20 listing, %6.5 transaction, %3 + $0.25 ödeme işlemi (vergi dahil tutardan), regulatory fee yok, Offsite Ads %15/%12 ve sipariş başı $100 sınırı. Fiyat motoru sınırı ve vergi etkisini hesaba katar.

### Test edilenler
- 66 birim + veritabanı testi (vitest): skor, fiyat, tag/başlık, DPI, metrikler, hazırlık, iddialar, CSV, yerel depo, depolama, migration + RLS (PGlite), anahtar şifreleme/maskeleme ve `integration_secrets` erişim kısıtı.
- 27 adımlı uçtan uca test (Playwright, üretim build'i).
- `typecheck`, `lint`, `build` temiz.

### Bekleyenler
- Supabase modunun canlı bir projeye karşı testi.
- Kalan modüller (Faz 2–8).
- AI Daily Brief (Claude API ile).

### Bilinen sınırlamalar
- Yerel mod tek süreçli geliştirme içindir; üretimde Supabase kullanılmalı.
- Vercel'de istek gövdesi sınırı büyük baskı dosyalarını (≫4.5 MB) Server Action ile yüklemeye izin vermez; Faz 3'te Supabase Storage'a doğrudan imzalı yükleme eklenecek.
- 12 mural ölçüsünün 5'i eksik.
- shadcn/ui yerine aynı desende yerel bileşenler kullanıldı.

### Gereken kullanıcı girdileri
1. Supabase + Vercel kurulumu (karar: 2026-12-04). Adımlar: `docs/DEPLOYMENT.md`.
2. ~~Etsy ücretlerinin doğrulanması~~ Mağaza ABD şirketi üzerinden; ABD ücretleri resmi Etsy kaynaklarından 2026-12-04'te doğrulandı.
3. Printseekers: malzeme teknik belgeleri, ölçü tablosu (12 mural ölçüsünün tamamı), maliyet/kargo teklifleri, minimum DPI ve renk profili, 28 × 42 in tekrar hedefinin onayı.
4. Etsy geliştirici uygulaması (keystring + shared secret + shop ID) — Faz 2; hazır olunca Ayarlar → Entegrasyonlar'dan girilir.
5. Claude API anahtarı (Ayarlar → Entegrasyonlar) ve görsel üretim sağlayıcısı tercihi — Faz 2–3.
6. Mevcut Etsy sipariş/istatistik CSV'leri (gerçek dashboard için).

### Sonraki geliştirme görevleri (Faz 2)
1. Veri kaynağı adapter arayüzü + CSV/XLSX import (eRank/Alura/EverBee formatları) → `market_research`, `keyword_metrics`.
2. Etsy Open API v3 OAuth akışı (yalnızca okuma kapsamlarıyla başlayarak).
3. Rakip ve rakip listing kaydı, snapshot zaman serisi, momentum.
4. Fırsat ekranı: kanıt kartları, skor + güven, ağırlık ayarları.
5. Claude API sağlayıcısı (structured output, maliyet limiti, cache) ile ilk Market Research Agent.
