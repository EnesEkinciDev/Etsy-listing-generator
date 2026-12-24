# Craftspire (eski adı: Vesper Fern Studio OS)

Vesper Fern Art Co. için araştırma → tasarım → üretim → ilan → pazarlama → ölçüm → optimizasyon süreçlerini
tek merkezden yöneten, veri odaklı duvar kâğıdı işletme sistemi.

> **Durum: Faz 1 (Foundation).** Dashboard, ürün yönetimi, artwork deposu, fiyat motoru, CSV içe aktarma ve ayarlar
> çalışıyor. Pazar istihbaratı, Design/Mockup Studio, ilan üretimi ve otomasyonlar sonraki fazlarda.
> Ayrıntı: [docs/DEVELOPMENT_ROADMAP.md](docs/DEVELOPMENT_ROADMAP.md)

## Hızlı başlangıç (yerel mod)

Supabase olmadan, tek yöneticili yerel JSON moduyla çalışır.

```bash
npm install
cp .env.example .env.local
# .env.local içinde:
#   AUTH_SECRET=$(openssl rand -base64 48)
#   LOCAL_ADMIN_PASSWORD=en-az-12-karakter
npm run dev
```

`http://localhost:3000` → yönetici şifresiyle giriş. Veriler `.data/` klasöründe tutulur (git'e girmez).

### API anahtarları (Claude, Etsy, Pinterest, ...)
Anahtarları `.env.local`'e yazmak zorunda değilsiniz: **Ayarlar → Entegrasyonlar** ekranından girilebilir.
Değerler sunucuda AES-256-GCM ile şifrelenir (`SECRETS_ENCRYPTION_KEY`, yoksa `AUTH_SECRET`), tarayıcıya geri
gönderilmez ve ekranda yalnızca son 4 karakter görünür. Anahtarı girilmemiş modüller hata vermez,
“Anahtar girilmedi” durumunu gösterir. “Kaydedildi” canlı bağlantının test edildiği anlamına gelmez.

## Supabase modu (üretim)

1. Supabase projesi oluşturun.
2. Migration'ları uygulayın: `supabase db push` (veya SQL Editor'de `supabase/migrations/*.sql` dosyalarını sırayla çalıştırın).
3. `.env.local` / Vercel ortam değişkenleri: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, sunucu işleri için `SUPABASE_SERVICE_ROLE_KEY`, panelden anahtar saklamak için `SECRETS_ENCRYPTION_KEY`.
4. Supabase Auth'ta kullanıcı oluşturun. İlk girişte kullanıcı için workspace ve varsayılan ayarlar otomatik oluşturulur.

Supabase değişkenleri tanımlıysa uygulama otomatik olarak Supabase moduna geçer.

> Supabase deposu şema düzeyinde PGlite ile test edildi; canlı bir Supabase projesine karşı henüz çalıştırılmadı.

## Testler

```bash
npm test            # 190 birim + migration testi
npm run typecheck && npm run lint && npm run build
```

Uçtan uca duman testi (114 kontrol) çalışan bir sunucuya karşı koşar ve global Playwright kullanır:

```bash
npm run build
AUTH_SECRET=... LOCAL_ADMIN_PASSWORD=... DATA_DIR=/tmp/vf-e2e/data npx next start -p 3100 &
BASE_URL=http://localhost:3100 LOCAL_ADMIN_PASSWORD=... DATA_DIR=/tmp/vf-e2e/data npm run test:e2e
```

## Dokümanlar

| Dosya | İçerik |
| --- | --- |
| [CLAUDE.md](CLAUDE.md) | Geliştirici/agent kuralları ve komutlar |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Supabase + Vercel ile canlıya alma adımları |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Mimari, modül bağımlılık haritası, veritabanı, entegrasyon matrisi, depo yapısı |
| [docs/BRAND_GUIDELINES.md](docs/BRAND_GUIDELINES.md) | Marka dili, palet, tipografi, mockup art direction |
| [docs/UI_STYLE.md](docs/UI_STYLE.md) | Craftspire arayüzünün renk, yazı ve biçim kuralları |
| [docs/PRODUCT_RULES.md](docs/PRODUCT_RULES.md) | Ürün tipleri, ölçüler, varyasyon, fiyat ve yayın kuralları |
| [docs/DATA_SOURCE_POLICY.md](docs/DATA_SOURCE_POLICY.md) | Veri kaynakları, doğrulama ve dürüstlük politikası |
| [docs/MOCKUP_ENGINE_SPEC.md](docs/MOCKUP_ENGINE_SPEC.md) | İki aşamalı mockup motoru teknik spesifikasyonu |
| [docs/DEVELOPMENT_ROADMAP.md](docs/DEVELOPMENT_ROADMAP.md) | Fazlar, kabul kriterleri, faz raporları |

## Eski uygulama

Önceki Gradio/Groq tabanlı Etsy ilan üreticisi `legacy/listing-generator/` altına taşındı ve değiştirilmedi.
Hugging Face Spaces kurulumu kökteki `app.py`'yi beklediği için, bu dal birleştiğinde Space ayarlarının
`legacy/listing-generator/app.py` yolunu kullanacak şekilde güncellenmesi veya Space'in ayrı bir dala bağlanması gerekir.
