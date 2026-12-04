# Mockup Engine Spesifikasyonu (Faz 4)

> Durum: spesifikasyon. Veritabanı tabloları (`mockup_templates`, `mockup_jobs`, `mockup_assets`, `quality_control_results`) Faz 1'de hazır; motor Faz 4'te.

## 1. Source Artwork Lock
Onaylı desen değiştirilemez kaynaktır. Yasak: redrawing, reinterpreting, reconstructing, outpainting, generative extension, AI ile yaklaşık desen, onaysız renk/ölçek değişimi, aynalama, motif/doku değişimi, “benzer” desen üretimi. Tüm mockup türleri için geçerlidir (hero, close-up, Pinterest dahil).

Her iş `mockup_jobs.source_asset_id` ve `source_sha256` kaydeder; worker başlamadan önce dosyanın hash'ini yeniden doğrular.

## 2. İki aşamalı iş akışı

### Aşama 1 — Interior generation
- AI sağlayıcısına yalnızca **boş duvarlı**, fotogerçekçi oda üretimi görevi verilir. Prompt duvar kâğıdı içeremez.
- Hedef duvar düzlemi düz, temiz, maskelenebilir; doğal yan ışık; kontrollü perspektif.
- Çıktı `mockup_templates.room_image_is_ai_generated = true` ile saklanır.

### Aşama 2 — Deterministik compositing (Python worker)
**Seamless:**
1. Orijinal tile'ın birebir kopyaları fiziksel tekrar ölçüsüyle döşenir: `px_per_inch_wall = wall_px_width / wall_width_in`; tile hedef boyutu = `repeat_w_in × px_per_inch_wall`.
2. Tekrar tipi uygulanır (straight / half-drop: her ikinci sütun `repeat_h/2` kaydırılır / brick: satır bazlı `repeat_w/2`).
3. Motif yönü korunur; döndürme/aynalama yok; offset kullanıcı parametresi.
4. Gerekli bölge deterministik kırpılır → `cv2.getPerspectiveTransform` + `warpPerspective` (Lanczos) ile duvar dörtgenine eşlenir.
5. Duvar maskesi ile sınırlanır; occlusion maskesi (mobilya) üstte kalır.

**Mural:** tek kompozisyon; duvar oranına göre yalnızca kırpma (esnetme yok, motif çoğaltma yok, yeni sahne alanı yok). Safe area ve panel kesim çizgileri önizlemede gösterilir.

**Işık:** oda görselinden türetilen luminance/gölge katmanı ayrı katman olarak `multiply/soft-light` ile uygulanır; desen pikselleri yeniden üretilmez. Yoğunluk parametresi kullanıcıda.

Gerçek compositing yapılamıyorsa yalnızca boş oda görseli teslim edilir ve `DRAFT` işaretlenir. AI'ın yeniden çizdiği duvar kâğıdı başarılı mockup sayılmaz.

## 3. Mockup Editor (UI)
Boş oda yükleme · kaynak desen seçimi · 4 köşe wall plane · polygon maske · mobilya maskesi düzenleme · duvar G/Y (in) · tekrar G/Y · ölçek · offset · perspektif ayarı · ışık yoğunluğu · kırpma önizlemesi · kaynak karşılaştırma · önce/sonra · export.
Otomatik duvar algılama başarısızsa manuel maske. Ölçek bilinmiyorsa “approximate scale” uyarısı (`mockup_assets.approximate_scale`).

## 4. Çıktılar
- Galeri: 4:3, 3200 × 2400 px, sRGB, yüksek kalite JPEG.
- Kare: 2000 × 2000 (ayrı kompozisyon kontrolü; ana motif kaybolmaz).
- Pinterest: 2:3, 1000 × 1500 (4:3'ten kör kırpma değil, ayrı kompozisyon).

## 5. Kalite kontrol
Her mockup için rapor (`quality_control_results`, `check_type = MOCKUP`):
source fidelity · renk tutarlılığı · tekrar doğruluğu · fiziksel ölçek · perspektif · maske doğruluğu · occlusion · kenar sızıntısı · motif koruma · ışık gerçekçiliği · thumbnail görünürlüğü · oda gerçekçiliği · çözünürlük · sıkıştırma.

- **Source fidelity:** görünür duvar bölgesi ters perspektifle düzleştirilir, ışık katmanı normalize edilir, kaynak tile ile hizalanıp SSIM + kenar haritası + renk farkı (ΔE2000) karşılaştırılır. Metrik tek başına onay vermez; görsel kontrol zorunludur.
- **Severe mismatch:** export bloklanır veya `DRAFT`.

## 6. Art direction ve sahne kütüphanesi
Sahneler: American Living Room, English Country Bedroom, European Dining Room, Victorian Sitting Room, Heritage Entryway, Reading Nook, Home Office, Nursery, Powder Room, Japandi Bedroom, Modern Organic Interior, Grandmillennial Interior, Cottage Kitchen, Boutique Hotel Interior, Architectural Close-Up.

| Stil | Styling |
| --- | --- |
| Light Botanical | natural oak, linen, ivory ceramic, soft daylight |
| Dark Botanical | walnut, aged brass, matte stone, muted accents, readable shadows |
| Vintage Floral | antique wood, muted fabrics, English country |
| Japanese Botanical | walnut, natural oak, minimal decoration |
| Forest Mural | natural wood, low furniture, unobstructed wall |
| Nursery | child-friendly muted colors, natural materials, safe realistic styling |

Ürüne uygun sahneler otomatik önerilir; tüm sahneler her üründe kullanılmaz; aynı oda/obje kombinasyonu tekrar edilmez (`mockup_templates.styling_tags` ile çeşitlilik takibi).

## 7. Kabul testleri (sentetik desenlerle)
- Bilinen ölçülü dama/ızgara deseni: tekrar sayısı ve hücre boyutu duvar ölçüsüyle ±%1.
- Half-drop deseni: ikinci sütun kayması tam `repeat_h/2`.
- Mural: en-boy oranı korunur (esnetme 0), yalnızca kırpma.
- Perspektif: dörtgen köşeleri ±1 px; ters dönüşüm sonrası SSIM eşiği.
- Maske dışında desen pikseli yok; occlusion maskesi altında desen yok.
- Export boyutları tam olarak 3200×2400 / 2000×2000.
- Kaynak dosyanın hash'i iş öncesi ve sonrası aynı.
