# Ürün Kuralları

## Ürün tipleri
`SEAMLESS_WALLPAPER`, `WALLPAPER_MURAL`, `HALF_WALL`, `TWO_SECTION`, `BORDER_INTEGRATED`, `ENGINEERED_VERTICAL`, `STRIPE`, `SAMPLE`.

- Seamless ve mural **karıştırılmaz**: mural tekrar tipi taşımaz, seamless “tekrarsız” olamaz (DB + form doğrulaması).
- Mural otomatik olarak seamless'a dönüştürülmez; esnetilmez, motif çoğaltılmaz, yeni alan üretilmez.
- Half-wall oranları (ör. üst %55 / alt %45 + ince çizgi) **ürüne özel** `design_versions.layout_spec` içinde saklanır; varsayılan değildir.
- Stripe ürünlerde yamulma, perspektif bozulması ve düzensiz genişlik kabul edilmez.

## Figür çeşitleri ve satış kanalları
- Ürün çeşitliliği figür içindedir: `figure_specs.kind` (tam figür, büst, diorama, minyatür, chibi). Hepsi figür akışını kullanır; figür dışı genel ürün tipi yoktur.
- Ürün bir kez hazırlanır; her kanala aynı `ChannelProduct` biçiminden gider. Sorunu olan ürün gönderilemez.
- Kanala ilk gönderim her zaman taslaktır ve kullanıcı onayı ister. “Yayında” durumu bağlantı + kullanıcı teyidi gerektirir.
- Kanal ücretleri kullanıcı girdisidir; girilmediyse kâr hesaplanmaz.

## Ölçüler
- Panel genişliği, tekrar ölçüsü ve kaynak görsel oranı **farklı kavramlardır**. Panel 28 in olsa bile tekrar genişliği otomatik 28 in kabul edilmez.
- Çalışma hedefi: panel 28 in, master repeat 28 × 42 in (2:3). Printseekers doğrulayana kadar `PENDING_PARTNER`.
- Bilinen numune adayları: 28 × 13 in, 11.7 × 8.3 in.
- Bilinen mural ölçüleri (G × Y): 84×60, 96×60, 96×72, 108×72, 120×84, 120×96, 132×96. **12 ölçünün 5'i eksik — tahmin edilmez**, kullanıcıdan beklenir.
- Panel, rulo, numune ve mural ayrı `size_kind`'dır.

## Baskı çözünürlüğü
- Gerekli piksel = fiziksel inç × DPI. Örnek: 28 × 42 in @150 DPI = 4200 × 6300 px; @300 DPI = 8400 × 12600 px.
- Gerçek minimum DPI ve renk profili Printseekers tarafından doğrulanır.
- Upscaling kayıp detayı garantiyle geri getirmez. Oran uyuşmazlığı esnetmeyle değil kırpma/yeniden üretimle çözülür.
- Dosya zinciri: `ORIGINAL → WORKING → UPSCALED → PRINT_CANDIDATE → PRINT_APPROVED → ARCHIVED`. ORIGINAL asla overwrite edilmez; teknik koşullar karşılanmadan `PRINT_APPROVED` yok.

## Varyasyonlar
- Etsy varyasyonu: **Size × Material**. Renk varyasyonu kullanılmaz; farklı paletler ayrı ürün.
- Malzemeler (partner doğrulamasına bağlı): Peel & Stick, Traditional / Unpasted, Pre-Pasted / Non-Woven, Vinyl.
- Maliyeti bilinmeyen varyasyon `null` kalır; fiyatlandırma “Maliyet eksik” gösterir.

## Fiyatlandırma
- Her varyasyon ayrı hesaplanır. Rakip fiyatı kopyalanmaz; rekabetçi fiyat yalnızca karşılaştırılabilir rakip verisi (aynı tip ve ölçü, numune hariç) varsa hesaplanır.
- `Net Contribution Profit = Net Sales Revenue − All Variable Costs`; `Contribution Margin = Profit / Revenue × 100`.
- Hesaplanan fiyatlar: başabaş, minimum kabul (min. marj), hedef marj, rekabetçi, önerilen normal (x.99'a yukarı yuvarlanır), promosyon (min. marjı koruyan en derin gerçek indirim).
- Negatif katkı kârı veya minimum marj altı varyasyon satışa hazır sayılmaz.
- Sahte referans fiyat ve yanıltıcı indirim yok. Numuneler ayrı stratejiyle fiyatlanır.
- Etsy ücretleri `fee_schedules`'ta, doğrulama durumu ve kaynağıyla tutulur.

## Yaşam döngüsü
`DISCOVERED → … → READY_TO_PUBLISH → PUBLISHED → TESTING → OPTIMIZING → WINNER → SCALING → ARCHIVED`

- Modüller bağımsızdır; ilgisiz aşamalar zorunlu onaya dönüşmez.
- **READY_TO_PUBLISH kapısı:** artwork (PRINT_APPROVED), ürün tipi, doğrulanmış ölçüler, doğrulanmış malzemeler, kontrol edilmiş mockup'lar, SEO doğrulaması, varyasyonlar, fiyat kontrolü, doğrulanmış müşteri iddiaları.
- **PUBLISHED ve SCALING** kullanıcı onayı ister. Etsy API olmadan sistem yayın yapmaz; yalnızca manuel yayımlanan ilanın ID'si kaydedilir.

## Müşteriye yönelik iddialar
Doğrulanmadıkça kullanılmaz: free worldwide shipping, made in USA, guaranteed delivery, eco-friendly, non-toxic, fireproof / Class A, waterproof, removable without damage, PVC-free, VOC-free, formaldehyde-free, GREENGUARD, water-based inks, washable.
Her iddia ilgili malzemenin teknik belgesine bağlanır (`materials.claims[].documentRef`). `findUnverifiedClaims()` metni tarar.

## Etsy SEO
- 13 tag, tag başına ≤ 20 karakter (otomatik sayılır), başlık ≤ 140 karakter. Limitler yayından önce resmi Etsy kaynaklarından yeniden doğrulanır.
- Keyword stuffing, aynı kelimenin aşırı tekrarı, rakip marka adı, telifli karakter ve ilgisiz trend ifadesi yok.

## Portföy
- Başlangıç dağılımı: %60 doğrulanmış evergreen · %25 yükselen trend · %15 deneysel. Gerçek veriye göre güncellenir.
- Küçük renk farklarından oluşan düşük farklılaşmalı katalog yok; her ürünün ayrı ticari amacı vardır.
- Dark floral = gül değildir: chrysanthemum, iris, magnolia, peony, dahlia, poppy, hellebore, camellia, wisteria, fern, olive, oak…
- Rakip tasarımı, görseli, açıklaması veya marka kimliği kopyalanmaz.
