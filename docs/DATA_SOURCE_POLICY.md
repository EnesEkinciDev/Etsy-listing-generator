# Veri Kaynağı Politikası

## İlkeler
1. **Uydurma yok.** Arama hacmi, satış, ziyaret veya maliyet yoksa değer `null`'dır ve arayüzde “Veri yok” yazar.
2. **Tahmin ≠ gerçek.** Sağlayıcı satış tahmini (eRank, EverBee vb.) gerçek satış değildir; `is_estimate = true` ve sağlayıcı adıyla saklanır.
3. **Platformlar arası metrikler aynı değildir.** Etsy, Pinterest, Google ve üçüncü taraf hacimleri ayrı `provider + metric_name` olarak tutulur, birbirine toplanmaz.
4. **Demo ≠ gerçek.** Demo kayıtları `origin = DEMO`; hesaplamalara varsayılan olarak girmez, gösterildiğinde kırmızı bant görünür, tek tıkla silinir.
5. **Yasal erişim.** Yetkisiz scraping, CAPTCHA aşma, rate-limit atlatma veya ToS ihlali yok. Erişim yoksa manuel/CSV import sunulur.
6. **Kaynak izlenebilirliği.** Her metrik: kaynak, kaynak URL, toplama tarihi, pazar, keyword, metrik adı, değer, tanım, gerçek/tahmin, güven seviyesi.
7. **Zaman serisi.** Tarihsel metrikler üzerine yazılmaz; her gözlem yeni satırdır.

## Yaygın hatalar (sistem bunları engeller)
- Bestseller rozeti satış adedi veya gelecekteki başarı kanıtı değildir.
- Mağaza toplam satışı tek bir ilanın satışı gibi kullanılmaz.
- Numune fiyatı tam boy fiyatla karşılaştırılmaz.
- Eski ilanların birikmiş yorum sayısı yeni ilanların satış hızıyla doğrudan kıyaslanmaz.
- Pinterest popülerliği doğrudan Etsy satış potansiyeli değildir; Etsy niyeti, rekabet, üretilebilirlik ve kârlılıkla birleştirilir.
- Korelasyon nedensellik olarak raporlanmaz; yetersiz örneklemde çıkarım yapılmaz.

## Güven seviyesi
- 0–1 arası faktör güveni; Data Confidence Score bunların ağırlıklı toplamıdır (eksik faktör 0 güven katar).
- Opportunity Score ile Data Confidence ayrı gösterilir. Düşük güvenli yüksek skorlar otomatik üretim kuyruğuna girmez (varsayılan eşik: güven ≥ 60, kapsam ≥ %70).

## Doğrulama süreci
| Bilgi | Doğrulayan | Kayıt |
| --- | --- | --- |
| Etsy ücretleri | etsy.com/legal/fees + Etsy Help (mağaza ülkesi: ABD, 2026-12-04) | `fee_schedules.verification/source/verified_at` |
| Etsy başlık/tag/attribute limitleri | Resmi Etsy dokümanı | `EtsyListingLimits.verifiedAt` |
| Ölçüler, malzemeler, maliyet, DPI, renk profili | Printseekers belge/teklif | `verification_status`, `source`, `cost_source` |
| Malzeme iddiaları | Malzeme teknik belgesi | `materials.claims[].documentRef` |
| Teslimat/vergi uygunluğu (UK, CA, AU, EU) | Printseekers + vergi danışmanı | Doğrulanana kadar pazar açılmaz |

## Freshness ve önbellek (Faz 2+)
- Pazar araştırması: 7 gün; keyword metrikleri: 14 gün; rakip snapshot: 7 gün; Pinterest trend: 7 gün.
- `ai_agent_runs.cache_key` ile aynı araştırma tekrar edilmez. Süreler Ayarlar'dan değiştirilebilir olacak.
