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
| 8 | Seamless repeat doğru döşeniyor | ✓ önizleme + seam analizi (mockup Faz 4) | `seam-and-qc.test.ts`, e2e 2×2/3×3 |
| 9 | Mural esnetilmiyor | Kısmen (oran kontrolü) | `print-resolution` testi; compositing Faz 4 |
| 10 | Perspective transform doğru | Faz 4 | — |
| 11 | Wall mask dışına desen taşmıyor | Faz 4 | — |
| 12 | Mobilya önüne desen uygulanmıyor | Faz 4 | — |
| 13 | Fiziksel ölçek doğru hesaplanıyor | ✓ DPI/piksel | `print-resolution` testi |
| 14 | Mockup export boyutları doğru | Faz 4 | — |
| 15 | API hatalarında kullanıcı bilgilendiriliyor | Kısmen | Form hata durumları; anahtarsız entegrasyonlar “Anahtar girilmedi” gösterir |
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


## Faz 2 + Faz 3 (çekirdek) raporu — 2026-12-04

### Tamamlanan özellikler
- **İstihbarat** (`/intelligence`): veri kaynakları (erişim şartı doğrulama işaretiyle), pazar kanıtları (kaynak, URL, tarih, pazar, keyword, metrik adı/değeri/tanımı, gerçek/tahmin, güven), keyword'ler + sağlayıcı bazlı metrikler (sağlayıcılar birleştirilmez), rakipler (segmentler, benchmark, segment kapsamı uyarısı), rakip ilanları + zaman serisi gözlemleri ve momentum (yalnızca gözlem farkı), numune/tam boy fiyatlar ayrı, sağlayıcı satış tahmini “Tahmin · sağlayıcı” olarak işaretli, Pinterest trend kayıtları.
- Tüm araştırma türleri için CSV içe aktarma (hepsi-ya-da-hiçbiri) ve boş şablon indirme (`/api/csv-templates/*`). Kazıma yok.
- **Fırsat motoru** (`/opportunities`): spec §11 brief alanları, kanıt bağlama, 9 faktör (değer + güven + zorunlu kanıt notu), skor geçmişi, ayarlanabilir ağırlıklar ve kuyruk eşikleri (`/settings/scoring`), fırsat → ürün + Design v1 brief dönüşümü.
- **Design Studio** (`/design-studio`): versiyonlu Product Brief, kural tabanlı İngilizce prompt motoru (seamless / mural / stripe / half-wall), rakip kopyalama ifadesi engeli, versiyon onay/ret.
- **Print QC**: piksel boyutu, oran, etkin DPI, ICC/renk uzayı, saydamlık, yatay/dikey/köşe seam analizi (straight, half-drop, brick), 2×2 / 3×3 önizleme, zorunlu görsel kontrol, koşullu `PRINT_APPROVED` kopyası (kaynak SHA-256 doğrulanır).
- **Üretim kataloğu** (`/production`): spec §19 alanları, manuel + CSV, doğrulama durumu (VERIFIED için tarih + kaynak zorunlu, DB kısıtı).

### Test edilenler
- 99 birim + PGlite migration testi; Playwright duman testi 51/51 (yeni akış: kaynak → kanıt/CSV → keyword → rakip CSV + momentum → Pinterest → fırsat skoru → ürün dönüşümü → brief → prompt → yükleme → QC → görsel kontrol → katalog doğrulama → PRINT_APPROVED).

### Bilinen sınırlamalar / varsayımlar
- Printseekers API bağlantısı yok; katalog boşken QC minimum DPI için **150 DPI varsayımı** kullanır ve bunu “VARSAYIM” olarak gösterir; bu durumda PRINT_APPROVED verilmez.
- Prompt motoru yapay zekâ kullanmaz; Claude ile iyileştirme ve görsel üretim sağlayıcısı henüz bağlı değil (anahtar girildiğinde eklenecek).
- Seam skoru piksel bazlıdır; yazı/filigran/bozuk motif/AI artefaktı otomatik tespit edilmez (görsel kontrol zorunlu).
- Mural için crop preview, safe-area ve panel kesim çizgisi görselleştirmesi Faz 4 (Mockup) ile gelecek.
- XLSX içe aktarma yok (CSV olarak kaydedip yükleyin). Supabase listeleri sayfa başına 1000 kayıtla sınırlı.
- Vercel ~4.5 MB istek sınırı büyük artwork yüklemelerini engeller (doğrudan Storage yüklemesi sonraki adım).

### Gereken kullanıcı girdileri
1. `20261205000001_research_production.sql` migration'ının canlı Supabase'de çalıştırılması (merge'den önce).
2. Printseekers teklif/dokümanından ürün tipi bazında minimum DPI, renk profili, maliyet ve süreler.
3. Kullanılan araştırma araçlarının (eRank/Alura/EverBee) CSV dışa aktarımları.

---

## Çoklu mağaza + 3D figür hattı — 2026-12-04

İkinci Etsy mağazası **MinorDeitiesUS** (fiziksel 3D baskı figür, New Mexico atölyesi; reçine ≤40 cm, PLA >40 cm; boyalı/boyasız; 4–21 in) aynı panelden yönetilir.

### Tamamlanan
- **Mağaza = workspace.** Sol menüde mağaza seçici (`vf_shop` çerezi, üyelikle doğrulanır). Ürünler, araştırma, fırsatlar, ücretler, koleksiyonlar mağazalar arasında karışmaz (RLS + yerel modda mağaza başına JSON dosyası).
- Ayarlar → **Mağazalar**: yeni mağaza (ad, iş modeli, SKU ön eki). Yeni mağaza iş modeline uygun varsayılanlarla açılır (figür: 10 boy, reçine/PLA/akrilik boya, figür koleksiyonları).
- **Entegrasyon kapsamı:** Etsy keystring + shared secret, Claude, OpenAI, Pinterest app, görsel worker “tüm mağazalarda ortak” (en eski mağazada saklanır); Etsy shop_id, Make webhook, Printseekers “mağazaya özel”. Printseekers figür mağazasında gizli.
- İş modeline göre ürün tipleri (FIGURE / FIGURE_SET / CUSTOM_FIGURE) ve menü (figürde Design Studio, Printseekers kataloğu, duvar mockup'ı gizli).
- **Figür kimliği & Etsy uygunluğu:** tasarım kaynağı, tasarımcı, ticari lisans (doğrulama tarih + bağlantı ister), fikri mülkiyet, görsel türü. Kontroller Etsy Creativity Standards (3D baskı = satıcının orijinal tasarımı; bitmiş ürünün gerçek fotoğrafı) ve IP politikasına dayanır. Engelleyici sorun READY_TO_PUBLISH'i durdurur; kullanıcı gerekçeli risk kabulü kaydedebilir (denetim kaydına girer, riskli alan değişince sıfırlanır).
- **Boy × bitiş varyasyonları ve maliyet motoru:** malzeme (ml/g), baskı/hazırlık/boyama saatleri, ek malzeme, ambalaj, kargo. Ayarlar → **Figür atölyesi** oranları (boş = bilinmiyor, 0 sayılmaz). Mağaza kuralına aykırı malzeme işaretlenir.
- **Fiyat:** mevcut Etsy ABD ücret motoru; aktif mağaza indirimi varsa kâr alıcının ödediği fiyattan hesaplanır. 30 günü aşan indirimde Etsy “truthful discount” rehberine dayalı uyarı.
- **İlan taslağı (US English):** başlık, 13 etiket, açıklama, materials; Etsy limitleriyle doğrulanır, doğrulanmamış iddia eklemez, lisanssız markayı başlık/etikete koymaz.
- Fırsat → ürün dönüşümü figürlerde Design Studio yerine figür kimliğine yönlenir.

### Test edilenler
- 125 birim + DB testi (yeni: `tests/unit/figures.test.ts`, yerel çoklu mağaza, PGlite'ta `create_shop`, SKU ön eki, figür tabloları, RLS ayrımı).
- 65 adımlı uçtan uca test (13 yeni figür/mağaza adımı). `typecheck`, `lint`, `build` temiz.

### Gereken kullanıcı girdileri
1. Migration `20261206000001_multi_shop_figures.sql` canlı Supabase'e (PR #3 migration'ından sonra) uygulanmalı.
2. Figür atölyesi oranları (reçine $/ml, PLA $/g, makine $/saat, işçilik, fire payı) ve her varyasyonun baskı verileri.
3. Her figür için tasarım kaynağı / lisans / IP bilgisi.
