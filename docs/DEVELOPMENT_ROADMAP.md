# Geliştirme Yol Haritası

Geliştirme planının tamamlanması yazılımın tamamlanması değildir. Bir faz; çalışan özellik + otomatik test + faz raporu ile kapanır.

| Faz | Kapsam | Durum |
| --- | --- | --- |
| 1 Foundation | Mimari, DB, auth, dashboard, marka ayarları, ürün yönetimi, depolama, entegrasyon ayarları | **Tamamlandı (yerel mod); Supabase canlı testi bekliyor** |
| 2 Market Intelligence | Etsy veri adapter'ı, rakip araştırması, keyword, Pinterest, fırsat skoru UI, kanıt takibi | Sırada |
| 3 Design Studio | Brief, prompt motoru, AI görsel sağlayıcı, versiyonlama, seamless önizleme, Print QC (Python worker) | Planlandı |
| 4 Mockup Engine | Bkz. MOCKUP_ENGINE_SPEC.md | Planlandı |
| 5 Listing & Production | SEO üretimi, doğrulama, galeri, malzeme/ölçü yönetimi, Printseekers kataloğu, export paketi | Planlandı |
| 6 Marketing | Pinterest içerik, takvim, Make.com, yayın akışı, UTM | **Tamamlandı (Pinterest)**; Etsy Ads hariç |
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
| 8 | Seamless repeat doğru döşeniyor | ✓ önizleme, seam analizi, mockup döşeme (straight/half-drop/brick) | `seam-and-qc.test.ts`, `mockup.test.ts`, e2e |
| 9 | Mural esnetilmiyor | ✓ oran uyuşmazsa render reddedilir, eksik alan üretilmez | `mockup.test.ts` |
| 10 | Perspective transform doğru | ✓ homografi + ters perspektif sadakat testi | `mockup.test.ts`, e2e |
| 11 | Wall mask dışına desen taşmıyor | ✓ maske rasterleştirme + EDGE_LEAKAGE kontrolü | `mockup.test.ts` |
| 12 | Mobilya önüne desen uygulanmıyor | ✓ occlusion poligonları | `mockup.test.ts`, e2e |
| 13 | Fiziksel ölçek doğru hesaplanıyor | ✓ DPI/piksel | `print-resolution` testi |
| 14 | Mockup export boyutları doğru | ✓ 3200×2400 ve 2000×2000 sRGB JPEG | `mockup.test.ts`, e2e |
| 15 | API hatalarında kullanıcı bilgilendiriliyor | Kısmen | Form hata durumları; anahtarsız entegrasyonlar “Anahtar girilmedi” gösterir |
| 16 | Failed job yeniden çalıştırılabiliyor | Şema hazır | `automation_jobs.attempts/max_attempts`; Faz 8 |
| 17 | İzinsiz ilan yayımlanmıyor | ✓ | e2e onay kontrolü; API yayın yolu yok |
| 18 | İzinsiz reklam harcaması değişmiyor | ✓ şema | `budget_approved_by`; reklam entegrasyonu yok |
| 19 | API secrets frontend'de görünmüyor | ✓ | e2e HTML/JS taraması |
| 20 | Onaysız üretim iddiası listing'e girmiyor | ✓ | `findUnverifiedClaims`, `listing.test.ts`, e2e (iddia → doğrulama hatası, export engelli) |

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
- Mural için crop preview Faz 4'te mockup editörüne eklendi; baskı dosyası üzerinde safe-area/panel kesim görselleştirmesi hâlâ yok.
- XLSX içe aktarma yok (CSV olarak kaydedip yükleyin). Supabase listeleri sayfa başına 1000 kayıtla sınırlı.
- Vercel ~4.5 MB istek sınırı büyük artwork yüklemelerini engeller (doğrudan Storage yüklemesi sonraki adım).

### Gereken kullanıcı girdileri
1. `20261205000001_research_production.sql` migration'ının canlı Supabase'de çalıştırılması (merge'den önce).
2. Printseekers teklif/dokümanından ürün tipi bazında minimum DPI, renk profili, maliyet ve süreler.
3. Kullanılan araştırma araçlarının (eRank/Alura/EverBee) CSV dışa aktarımları.

## Faz 4 (Mockup motoru) raporu — 2026-12-04

### Tamamlanan özellikler
- **Oda şablonları** (`/mockup-studio`): boş oda görseli yükleme (yönü düzeltilmiş sRGB JPEG, SHA-256), sahne (spec §16 kütüphanesi, 15 sahne), kaynak türü (AI / gerçek / lisanslı; DB kısıtıyla tutarlı), duvar ölçüsü + “tahmini” işareti, ürün başına kullanım sayısı.
- **Şablon editörü** (`/mockup-studio/templates/[id]`): dört köşe duvar düzlemi (sürüklenebilir), isteğe bağlı duvar poligonu, mobilya (occlusion) maskeleri, perspektif raporu, 12 in kalibrasyon ızgarası önizlemesi.
- **Aşama 1 prompt'u**: ürüne göre stil profili ve sahne önerisi, ürün başına değişen stil öğeleri, yalnızca boş duvar isteyen İngilizce prompt + negative prompt (desen tarif edilmez).
- **Aşama 2 compositing** (`/mockup-studio/[productId]`): homografi ile perspektif, orijinal karonun fiziksel ölçekte birebir döşenmesi (straight/half-drop/brick), mural için esnetmesiz kırpma (oran uyuşmazsa reddedilir, eksik alan üretilmez), ayrı ışık katmanı, ölçek/offset/ışık/kırpma ayarları, panel çizgileri (yalnızca önizleme), önce/sonra ve kaynak karşılaştırması. Tarayıcı önizlemesi ve sunucu export'u aynı saf çekirdeği (`src/lib/domain/mockup.ts`) kullanır.
- **Export**: 4:3 3200×2400 ve 1:1 2000×2000, sRGB ICC gömülü JPEG q92 4:4:4. Her çıktı kaynak SHA-256, şablon anlık görüntüsü ve render parametreleriyle kaydedilir.
- **Mockup QC** (spec §17): ters perspektif kaynak sadakati (ışık katmanı çıkarılarak), renk kayması, tekrar/fiziksel ölçek (yaklaşık ölçek nedenleriyle), mural kapsaması, perspektif, duvar kadraj payı (hero %60–75), mobilya maskesi, kenar taşması, küçük önizleme görünürlüğü, çıktı çözünürlüğü, sıkıştırma/ICC, AI oda bildirimi, zorunlu görsel kontrol listesi. Kritik sorun → `QC_FAILED` (taslak, export engelli). Onay görsel kontrol listesinin tamamını ister. “Yayına hazır” kapısı artık güncel versiyon için onaylı 4:3 hero mockup arar.

### Test edilenler
- 117 birim + PGlite migration testi (yeni: `mockup.test.ts` 17 test, migration kısıt testi); Playwright duman testi 64/64 (çoklu mağaza ile birleştirildikten sonra 78/78; yeni akış: oda prompt'u → oda yükleme → köşe + mobilya maskesi → önizleme → 3200×2400 render → QC → export → görsel kontrol → kare export → orijinal hash değişmedi).

### Bilinen sınırlamalar / varsayımlar
- Görsel üretim sağlayıcısı yok: boş oda görselini sistem üretmez; prompt'la üretilen veya kendi çekilen oda yüklenir.
- Otomatik duvar algılama yok; köşeler ve maskeler elle çizilir.
- Render istek içinde çalışır (~2–5 sn); arka plan kuyruğu Faz 8.
- Sadakat metriği piksel bazlıdır; ışık/oda gerçekçiliği görsel kontrol ister.
- Panel genişliği marka çalışma hedefinden (28 in, doğrulanmamış) gelir; ürüne özel tekrar ölçüsü yoksa çalışma hedefi kullanılır ve mockup “yaklaşık ölçek” işaretlenir.

### Gereken kullanıcı girdileri
1. `20261207000001_mockup_engine.sql` migration'ının canlı Supabase'de çalıştırılması (merge'den önce).
2. Her sahne için boş oda görselleri ve mümkünse gerçek duvar ölçüleri.

---

## Çoklu mağaza + 3D figür hattı — 2026-12-04

İkinci Etsy mağazası **MinorDeitiesUS** (fiziksel 3D baskı figür, New Mexico atölyesi; reçine ≤40 cm, PLA >40 cm; boyalı/boyasız; 4–21 in) aynı panelden yönetilir.

### Tamamlanan
- **Mağaza = workspace.** Sol menüde mağaza seçici (`vf_shop` çerezi, üyelikle doğrulanır). Ürünler, araştırma, fırsatlar, ücretler, koleksiyonlar mağazalar arasında karışmaz (RLS + yerel modda mağaza başına JSON dosyası).
- Ayarlar → **Mağazalar**: yeni mağaza (ad, iş modeli, SKU ön eki). Yeni mağaza iş modeline uygun varsayılanlarla açılır (figür: 10 boy, reçine/PLA/akrilik boya, figür koleksiyonları).
- **Entegrasyon kapsamı:** Etsy keystring + shared secret, Claude, OpenAI, Pinterest app, görsel worker “tüm mağazalarda ortak” (en eski mağazada saklanır); Etsy shop_id, Make webhook, Printseekers “mağazaya özel”. Printseekers figür mağazasında gizli.
- İş modeline göre ürün tipleri (FIGURE / FIGURE_SET / CUSTOM_FIGURE) ve menü (figürde Design Studio, Printseekers kataloğu, duvar mockup'ı gizli).
- **Figür bilgisi:** karakter, seri/oyun (rakip araştırması için), mağaza bölümü, isteğe bağlı model tasarımcısı, parça sayısı, bitişler. Lisans/IP bilgisi istenmez ve yayına hazırlığı engellemez (Enes kararı, 4 Ara 2026); şemadaki lisans/IP sütunları nötr varsayılanla kalır.
- **Boy × bitiş varyasyonları ve maliyet motoru:** malzeme (ml/g), baskı/hazırlık/boyama saatleri, ek malzeme, ambalaj, kargo. Ayarlar → **Figür atölyesi** oranları (boş = bilinmiyor, 0 sayılmaz). Mağaza kuralına aykırı malzeme işaretlenir.
- **Fiyat:** mevcut Etsy ABD ücret motoru; aktif mağaza indirimi varsa kâr alıcının ödediği fiyattan hesaplanır. 30 günü aşan indirimde Etsy “truthful discount” rehberine dayalı uyarı.
- **İlan taslağı (US English):** başlık, 13 etiket, açıklama, materials; Etsy limitleriyle doğrulanır, doğrulanmamış iddia eklemez, seri/marka adını başlık/etikete koymaz (Etsy marka kuralı), yalnızca not düşer.
- Fırsat → ürün dönüşümü figürlerde Design Studio yerine figür kimliğine yönlenir.

### Test edilenler
- 125 birim + DB testi (yeni: `tests/unit/figures.test.ts`, yerel çoklu mağaza, PGlite'ta `create_shop`, SKU ön eki, figür tabloları, RLS ayrımı).
- 65 adımlı uçtan uca test (13 yeni figür/mağaza adımı). `typecheck`, `lint`, `build` temiz.

### Gereken kullanıcı girdileri
1. Migration `20261206000001_multi_shop_figures.sql` canlı Supabase'e (PR #3 migration'ından sonra) uygulanmalı.
2. Figür atölyesi oranları (reçine $/ml, PLA $/g, makine $/saat, işçilik, fire payı) ve her varyasyonun baskı verileri.
3. Her figür için karakter ve seri bilgisi.

---

## Faz 5 (Listing & SEO Studio, galeri, ürün export) raporu — 2026-12-04

### Tamamlanan özellikler
- **İlan motoru** (`src/lib/domain/listing-engine.ts`): brief, doğrulanmış malzeme/ölçü, fırsat keyword'leri ve araştırma keyword'lerinden (yalnızca ürünle kelime paylaşanlar) ABD İngilizcesi başlık (≤140, ~15 kelime altı), 13 tag (≤20 karakter, aynı kelime en fazla 2 tag'de), 12 bölümlü açıklama, attribute'lar, kategori/varyasyon önerisi, Pinterest pin metinleri, SEO stratejisi ve alt text'ler. Deterministik (aynı girdi → aynı çıktı); rakip adları temizlenir.
- **Doğrulama raporu**: başlık/tag kuralları, keyword stuffing, doğrulanmamış iddia, rakip adı, marka/telifli terim, seamless başlıkta “mural”, mural/numune ifadesi, mockup bildirimi, doğrulanmış malzeme/ölçü yokluğu. Hata varken sürüm taslak kalır, onaylanamaz ve export edilemez.
- **Sürümleme**: her üretim/düzenleme yeni `listing_versions` satırı; onay anında güncel veriyle yeniden doğrulama ve Design Version eşleşmesi. Onay ürünü `LISTING_GENERATED` durumuna taşır.
- **Galeri planı** (8 slot, spec §21): hero/geniş/ikinci oda onaylı mockup'lardan; düz desen önizlemesi orijinalden; ölçü, malzeme ve numune/kurulum kartları gerçek metin katmanıyla (paketlenmiş DejaVu fontu) ve yalnızca doğrulanmış veriyle. Gerçek baskı detayı yapay görselle doldurulmaz, eksik gösterilir.
- **Export paketi (ZIP)**: listing.txt, listing.json, sıralı görseller + alt text dosyaları, eksik slotları ve mockup bildirimini listeleyen README. Onaysız sürüm `_DRAFT` adlıdır. Etsy'ye yükleme kullanıcı tarafından elle yapılır.
- **Ekranlar**: `/listings` (ürün tablosu, sürüm/durum/hata sayısı), `/listings/[productId]` (düzenleme, tag uzunlukları, rapor, onay, export, attribute/SEO/Pinterest, sürümler, galeri). Ürün sayfasında İlan sekmesi.
- **Yayına hazır kapısı**: güncel Design Version için onaylı ilan sürümü şartı (`seoValidated`).
- Çoklu mağaza: figür ürünleri bu motoru kullanmaz; figür ilan sekmesine yönlendirilir.

### Test edilenler
- 151 birim + DB testi (yeni: `tests/unit/listing.test.ts` 18 test; migration kısıt testi).
- Uçtan uca 100/100 (yeni 22 adım: üretim, galeri, 20+ karakterli tag reddi, doğrulanmamış iddia → taslak + export engeli, katalog doğrulaması sonrası 13 tag, kartlar, DRAFT export, onay, onaylı ZIP içeriği, ürün İlan sekmesi).

### Bilinen sınırlamalar
- Metin motoru kural tabanlıdır; Claude anahtarı girildiğinde iyileştirme katmanı eklenmedi (sonraki iş).
- Keyword hacim verisi yoksa tag'ler “tahmini” kabul edilir; kategori önerisi sabit Etsy yolu önerir, taksonomi ID'si Etsy API ile doğrulanmalı.
- Ölçü kataloğunda mevcut satırı düzenleme formu yok (yalnızca ekleme); bir ölçüyü doğrulandı yapmak için yeni satır eklenmeli.
- Etsy API bağlı olmadığı için ilan Etsy'ye gönderilmez.

### Gereken kullanıcı girdileri
1. `20261208000001_listing_studio.sql` migration'ının canlı Supabase'de çalıştırılması (merge'den önce).
2. Printseekers'tan malzeme ve ölçülerin doğrulanması (doğrulanmamışken ilan onaylanamaz).
3. Gerçek baskı detay fotoğrafı (galeri slotu 4).

---

## Faz 6 (Pinterest Marketing Studio) raporu — 2026-12-05

### Tamamlanan özellikler
- **Pinterest motoru** (`src/lib/domain/pinterest.ts`, saf ve test edilebilir): 7 içerik türü (ürün vitrini, oda ilhamı, iç mekân fikirleri, renk paleti, koleksiyon, sezonluk, stil rehberi) için ABD İngilizcesi pin başlığı (≤100), açıklama (≤500 hedef, 800 sınır), anahtar ifadeler (≤10, hashtag yok), alt text (≤500), pano önerisi. Deterministik; onaylı ilanın tag'leri ve brief kullanılır.
- **Doğrulama**: uzunluk, doğrulanmamış iddia, rakip adı, marka/telifli terim, seamless↔mural ayrımı, hedef bağlantı (https, Etsy ilanı tercih), UTM, onaylı + güncel tasarım sürümüne ait görsel, 2:3 olmayan görselde uyarı, AI oda bildiriminde mockup ifadesi.
- **2:3 dikey Pinterest görseli**: Mockup Studio'ya `PORTRAIT_2_3` (1000×1500) formatı eklendi. 4:3 export kırpılmaz; oda şablonundan ayrı kompozisyon olarak render edilir, aynı mockup QC ve görsel kontrolden geçer. Desen değiştirilmez.
- **UTM ve hedef**: `utm_source=pinterest`, `utm_medium=social`, `utm_campaign=<sku>`, `utm_content=<içerik türü>[-vN]`. Etsy'ye elle yüklenen ilanın bağlantısı ürün sayfasından girilir; girilmezse hedef mağaza sayfasıdır (uyarıyla).
- **Spam önleme** (kural tabanlı, Pinterest'in resmî sınırı değil): aynı görsel+metin parmak izi, aynı ürünün pinleriyle %90+ metin benzerliği → hata; aynı ürün 24 saat içinde ikinci pin, aynı görsel aynı panoya 30 gün içinde → planlanamaz; günde 10+ pin → uyarı. Tekrar eden taslak hiç oluşturulmaz.
- **İş akışı**: Ürün onaylı (onaylı mockup) → İçerik oluşturuldu → İçerik onaylı (kullanıcı) → Zamanlandı (ET saatiyle, kurallara uyan öneriler) → Yayınlandı (kullanıcı pin bağlantısıyla teyit eder) → Performans ölçülüyor. Onaylı/zamanlanmış içerik düzenlenirse onay kalkar. DB kısıtları: onay kaydı + görsel + hedef olmadan APPROVED/SCHEDULED/PUBLISHED yok; PUBLISHED yayınlayan kullanıcı ve yöntem ister.
- **Make.com**: webhook girildiyse zamanlanmış pin kullanıcının tıklamasıyla JSON (metin, bağlantı, pano, zaman, base64 JPEG) olarak gönderilir; başarılı gönderim pini “yayınlandı” yapmaz. Hata FAILED + mesaj olarak kaydedilir. Anahtar yoksa “Anahtar girilmedi”.
- **Performans**: pin başına dönemsel gösterim/kaydetme/pin tıklaması/dış tıklama (elle veya CSV, hepsi-ya-da-hiçbiri, pin bağlantısıyla eşleşme). Eksik metrik NULL kalır; oranlar yalnızca iki alanın da bulunduğu dönemlerden; demo hariç.
- **Ekranlar**: `/pinterest` (durum sayaçları, ürünler, 14 günlük takvim, performans tablosu, metrik CSV içe aktarma, panolar), `/pinterest/[productId]` (Etsy bağlantısı, paket oluşturma, pin düzenleme, doğrulama, onay, zamanlama, Make gönderimi, yayın teyidi, metrik girişi).

### Test edilenler
- 165 birim + DB testi (yeni: `tests/unit/pinterest.test.ts` 13 test; migration testinde Faz 6 kısıtları).
- Uçtan uca 114/114 (yeni 14 adım: 2:3 render ve onay, Etsy bağlantısı, 3 taslak + UTM, tekrar engeli, onay, ET zamanlama önerisi, Make anahtarsız durumu, 24 saat kuralı, düzenlemede onayın kalkması + iddia hatası, takvim, yayın teyidi, hatalı/geçerli metrik CSV'si, performans tablosu).

### Bilinen sınırlamalar / varsayımlar
- Pinterest API bağlı değil (OAuth + uygulama onayı gerekir): pin yayınlama ve metrik çekme otomatik değil.
- Varsayılan yayın saatleri (ET 20:30 / 13:00) doğrulanmış veri değil, başlangıç varsayımıdır.
- Etsy istatistiklerinin UTM parametrelerini raporladığı doğrulanmadı; UTM kendi takibiniz içindir.
- Figür mağazası için pin paketi yok (figür hattında onaylı mockup akışı yok).
- Pano listesi elle girilir; Pinterest'teki panolar otomatik okunmaz.

### Gereken kullanıcı girdileri
1. `20261209000001_pinterest_marketing.sql` migration'ının canlı Supabase'de çalıştırılması (merge'den önce).
2. Pinterest panolarınızın adları (ve Make senaryosu kullanacaksanız pano ID'leri).
3. İsteğe bağlı: Make.com senaryosu + webhook URL'si (Ayarlar → Entegrasyonlar).
4. Etsy'ye yüklenen her ilanın bağlantısı (pin hedefi için).


## Çoklu AI metin sağlayıcı katmanı — 2026-12-05

### Tamamlanan
- `src/lib/ai/providers.ts`: Gemini, Groq, OpenRouter, Mistral, Cloudflare Workers AI (OpenAI uyumlu tek istemci) ve Claude (resmi SDK). Sıra Ayarlar → Entegrasyonlar → “AI metin sağlayıcı sırası”ndan; anahtarı olmayan atlanır, limit/hata/bozuk JSON'da sıradakine geçilir.
- `src/lib/domain/listing-ai.ts`: AI yalnızca başlık, 13 tag ve açıklama girişini yazar; malzeme/ölçü/üretim/uyarı bölümleri kural motorundan gelir. Tag'ler 20 karakter ve karakter setine göre temizlenir, eksikler kural motorundan tamamlanır. Sonuç `validateListing`'den geçer (uydurma iddia → DRAFT).
- İlan sayfasında “AI ile oluştur” (anahtar yoksa gizli, yerine bağlantı notu). Sürümde `generator = ai:<sağlayıcı>:<model>`, atlanan sağlayıcılar SEO notlarında.
- Varsayılan modeller (2026-12-05): gemini-3.8-flash, openai/gpt-oss-120b (Groq), openrouter/free, mistral-small-latest, @cf/openai/gpt-oss-120b, claude-opus-5-5. Hepsi panelden değiştirilebilir.

### Test edilenler
- `tests/unit/ai-text.test.ts` (12 test): sıra çözümleme, uç noktalar, zincirde geri düşme, anahtarın hata kaydına sızmaması, JSON ayıklama, tag temizliği, mural/seamless cümlesinin korunması, uydurma iddianın doğrulamada yakalanması.
- E2E 100/100. Sahte anahtarlarla canlı çağrı: Claude 401 ve Gemini 400 doğru Türkçe mesaja çevrildi.

### Bilinen sınırlamalar
- Gerçek anahtarla canlı metin kalitesi henüz denenmedi.
- Gemini ücretsiz katmanında Google girdileri ürün geliştirmede kullanabilir; bu yüzden sağlayıcılara yalnızca ürün bilgisi gönderilir.
- Figür ilanları (MinorDeitiesUS) henüz bu katmanı kullanmıyor.


## Çoklu satış kanalı + figür çeşitleri — 2026-12-24

### Tamamlanan
- **Figür çeşitleri**: tam figür, büst, diorama, minyatür, chibi (Figür bilgisi sekmesi). Hepsi aynı boy, maliyet ve ilan akışını kullanır; başlık, etiket, AI girdisi ve Shopify ürün türü çeşide göre yazılır. Figür dışı ürün (tişört, kupa…) kapsam dışıdır.
- **Satış kanalları** (`/channels`): Etsy (her mağazada hazır), Shopify ve diğer kanallar; kanal başına fiyat farkı ve ücret. Ücret veya maliyet eksikse kâr hesaplanmaz.
- **Kanallar sekmesi** (bütün ürünlerde): eksikler, kanal fiyatı ve kârı, durum (Hazırlanıyor → Taslak gönderildi → Yayında → Durduruldu). “Yayında” yalnızca bağlantı + kullanıcı teyidiyle.
- **Shopify**: onay kutusuyla taslak gönderme ve güncelleme (Admin GraphQL 2026-10 `productSet`, client credentials), bağlantı testi, anahtarsız kullanım için ürün CSV'si.

### Test edilenler
- `tests/unit/channels.test.ts`, `tests/unit/shopify.test.ts` (sahte yanıtlarla), migration testinde kanal ve figür çeşidi kısıtları ve RLS, uçtan uca kanal ve figür çeşidi adımları.

### Bilinen sınırlamalar
- **Gerçek bir Shopify mağazasına gönderim henüz denenmedi.**
- Görseller gönderilmez (Shopify herkese açık bağlantı ister, dosyalarımız özeldir); taslağa Shopify'da eklenir.
- Etsy'deki sürekli indirim diğer kanallara taşınmaz; kanal fiyat farkı kullanılır.
- Siparişler kanala göre ayrılmaz; Shopify siparişleri içe aktarılmaz.
- Etsy'ye API ile gönderim yoktur; Etsy durumu elle teyit edilir.

### Gereken kullanıcı girdileri
1. `20261224000001_sales_channels_and_figure_kinds.sql` migration'ının canlı Supabase'de çalıştırılması (merge'den önce).
2. Shopify mağazası; aynı Shopify hesabının Dev Dashboard'unda `write_products` izinli, mağazaya kurulu uygulamanın client ID ve secret'ı.


## Ajans düzeni: tanıtım sayfası + tek girişte iki panel — 2026-12-23

### Tamamlanan
- **Tanıtım sayfası**: oturumsuz ziyaretçi `/` adresinde ajans sayfasını görür (`src/app/tanitim`, `proxy.ts` rewrite). Giriş ve başvuru sayfaları aynı görsel dile geçti. Arama motorlarına kapalı (`robots: noindex`, kök layout).
- **3D figür öncelikli** (Enes, 2026-12-24): tanıtım, giriş ve başvuru yalnızca 3D figürü anlatır; seçim yoksa figür mağazası açılır ve listelerde önce gelir. Duvar kâğıdı hattı Enes’in kendi kullanımı için aynen çalışır. Sayfadaki beş figür ve boş kaide: `scripts/figures/render.cpp` (bilgisayar çizimi, ürün fotoğrafı değil).
- **Görünüm yenilendi** (Enes, 2026-12-24: “daha elit ve lüks”): siyah-beyaz galeri düzeni, Marcellus + Hanken Grotesk, keskin köşeler. Token'lar ve kurallar `docs/UI_STYLE.md`.
- **Çok kanal, tek ürün: figür** (Enes, 2026-12-24; yapı örneği Printify, çok ürün türü fikri aynı gün geri alındı): tanıtım yalnızca figürü anlatır. Yalnızca çalışan satış kanalı “Kullanımda” yazar; Shopify açılınca `CHANNELS` (`src/app/tanitim/page.tsx`) güncellenir.
- **Tek giriş**: girişten sonra açılan panel e-postaya tanımlı yetkiden çıkar (`src/lib/auth/home.ts`, `src/lib/domain/panels.ts`). Ana panel yetkisi (`platform_accounts.is_admin`) → `/ana-panel`; mağaza üyesi → kendi paneli; üretim müşterisi → `/portal`; mağazasız davetli → `/kurulum`.
- **Ana panel** (`/ana-panel`): ajans özeti, tüm mağazalar, başvurular, kullanıcılar & yetkiler, ana ayarlar. Ayrı uygulama değildir: aynı menünün üstünde, yalnızca yetkili e-postaya görünür. `/platform` yeni adrese yönlenir.
- Ana panel yetkisi, mağazadaki daha dar üyelikten önce gelir (proxy ve `getMemberAccessForShop`; RLS `is_platform_admin()` zaten böyleydi). Yalnızca üretim müşterisi olan hesaba verilemez. Migration gerekmez.

### Test edilenler
- `tests/unit/panels.test.ts`; uçtan uca testte tanıtım, giriş yönlendirmesi ve ana panel sayfaları.
- Beş hesap türüyle giriş ve yetki ver/kaldır akışı, taklit Supabase sunucusuna karşı elle çalıştırıldı (canlı Supabase'e karşı değil).


## Yeniden davet ve şifre güncelleme — 2026-12-24

### Tamamlanan
- Süresi dolmuş davet yeniden gönderilir (hesap satırından ya da aynı e-postayı tekrar davet ederek); “Davet bekliyor” rozeti.
- Ana panel: tek kullanımlık bağlantı oluşturma ve hesaba yeni şifre verme (`src/lib/auth/accounts.ts`, `src/app/actions/accounts.ts`). Mağaza sahibi yalnızca e-posta gönderebilir; aksi halde ekibine eklediği herhangi bir hesabı ele geçirebilirdi.
- Giriş ekranında “Şifremi unuttum”, menülerde “Şifremi değiştir”. Migration gerekmez.

### Test edilenler
- `tests/unit/account-access.test.ts`; yerelde gerçek Supabase Auth (GoTrue) + PostgREST ve depo migration'larıyla 23 adımlık tarayıcı testi.


## Fiyat & maliyet tablosu — 2026-12-24

### Tamamlanan
- **Tek tablo** (`/sizes`, menüde Ürünler → Fiyat & maliyet): her boy × boyasız/boyalı için malzeme, baskı, hazırlık ve boyama işçiliği, ambalaj, diğer, ödenen/alınan kargo, Etsy fiyatı ve müşteri fiyatı yerinde düzenlenir. Toplam maliyet, Etsy ücretleri sonrası kâr ve önerilen fiyat yazarken hesaplanır (`src/lib/domain/figure-pricing.ts`).
- **Ana panel → Figür fiyatları** (`/ana-panel/fiyatlar`): ana panel yetkilisi aynı tabloyu her figür mağazası için, o mağazaya geçmeden düzenler (Enes, 2026-12-24). Mağaza ekibinde satış fiyatları “Fiyat yönetimi” yetkisi ister.
- Üründe boş bırakılan maliyet, kargo ve fiyat tablodan gelir; ürüne özel değer önce gelir (`resolveVariant`). “Bütün boyları ekle” ve ürünün Fiyat sekmesinde toplu düzenleme.
- Migration `20261224000002_size_sale_prices.sql` birleştirmeden önce uygulanmalıdır.

### Test edilenler
- `tests/unit/figure-pricing.test.ts`, PGlite migration testi, uçtan uca testte tablo, ana panel ve ürüne yansıma.

### Bilinen sınırlamalar
- Ana paneldeki ekran yerel modda denendi; canlı Supabase hesabıyla henüz denenmedi.


## Müşteri siparişinde durum takibi — 2026-12-24

### Tamamlanan
- Durumlar: Alındı → Üretimde → Boyanıyor → Paketlendi → Kargolandı → Teslim edildi (ve İptal). Boyasız figürde boyama adımı gösterilmez (`orderProgress`, `src/lib/domain/client-orders.ts`).
- Ekip durumu sipariş satırındaki listeden seçer, seçim anında kaydolur ve denetim kaydına eski/yeni durumla yazılır. Takip kodu ve not ayrı formdadır; durumu değiştirmez.
- Müşteri portalında durum rozeti, adım çubuğu ve her durumun sayısı görünür. “Açık” filtresi henüz kargolanmamış siparişlerin tamamını kapsar.
- Migration `20261224000003_client_order_statuses.sql` birleştirmeden önce uygulanmalıdır; yoksa yeni durumlar kaydedilmez.

### Test edilenler
- Birim testleri, PGlite migration testi, uçtan uca testte durum seçimi ve takip kodu.

### Bilinen sınırlamalar
- Müşteri portalı yerel modda açılmadığı için portal ekranı tarayıcıda denenmedi; ekiple aynı tablo bileşenini kullanır.
- Durum değişince müşteriye e-posta gitmez.


## Fiyat tablosunda kâr marjı — 2026-12-25

### Tamamlanan
- Fiyat & maliyet ve Ana panel → Figür fiyatları tablolarında **Kâr marjı (%)** alanı. Marj, alıcının ödediği toplamın maliyet, Etsy ücretleri ve iade payından sonra kalan oranıdır; mağazanın hedef marjı (`targetMarginPct`) olarak kaydedilir ve figür ürünlerinin fiyat sekmesinde de geçerlidir.
- Önerilen fiyat yazarken güncellenir; tek satır tıklanarak ya da “Önerilenleri Etsy fiyatı yap” ile topluca Etsy fiyatına alınır. Kaydedilene kadar hiçbir şey değişmez.
- “Fiyat yönetimi” yetkisi ister; Ayarlar'daki minimum marjın altına inemez. Migration gerekmez.

### Test edilenler
- `tests/unit/figure-pricing.test.ts` ve uçtan uca testte marj değişimi, öneriyi alma ve kalıcılık.

### Bilinen sınırlamalar
- Marj mağaza genelindedir; boya özel marj saklanmaz. Marj değiştirilip tek satırın önerisi alınarak boya göre farklı fiyat verilebilir.
