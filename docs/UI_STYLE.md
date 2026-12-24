# Craftspire arayüz stili

Yön: müze kataloğu. Siyah, porselen beyazı ve gri; renk yalnızca anlam taşıdığında (hata, uyarı, onay) kullanılır.

## Renk
Değerler `src/app/globals.css` içindedir. Sınıf adları ilk paletten kalmış **rol** adlarıdır:

| Sınıf | Rol |
| --- | --- |
| `charcoal`, `charcoal-2` | Koyu zemin, metin, birincil düğme / koyu zeminde yükseltilmiş yüzey |
| `ivory`, `ivory-2` | Sayfa zemini, koyu zeminde metin / açık yüzey |
| `gold` | Gümüş vurgu, yalnızca koyu zeminde veya rozet zemini |
| `teal` | Bağlantı, odak, seçili alan |
| `burgundy` | Hata, silme, demo bandı |
| `ok`, `warn` (`-bg`, `-line`) | Onay ve uyarı |
| `muted`, `mist` | İkincil metin: açık zeminde / koyu zeminde |

Bileşenlere sabit hex yazılmaz; yeni anlam gerekiyorsa token eklenir.

## Yazı
- Başlık ve marka adı: **Marcellus** (`font-serif`, tek kalınlık; kalın sınıfı etkisizdir).
- Gövde, form, sayı: **Hanken Grotesk**.
- Marka adı izlemeli büyük harftir ve `lang="en"` taşır (Türkçe büyütmede İ olmasın). Etiket ve tablo başlıkları cümle düzenindedir.

## Biçim
- Köşeler 1–3 px, gölge yok, ayrım ince çizgiyle.
- Tanıtım sayfasındaki heykel bilgisayar çizimidir; ürün fotoğrafı olarak sunulmaz.
