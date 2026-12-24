# Canlıya alma — Supabase + Vercel

Bu rehber, Vesper Fern Studio OS'u **Supabase** (veritabanı, giriş, dosya deposu) ve **Vercel**
(uygulama barındırma) üzerinde çalıştırmak için gereken adımları listeler. Kodla yapılabilecek her şey
depoda hazırdır; aşağıdaki adımlar hesap ve gizli anahtar gerektirdiği için **mağaza sahibi tarafından elle** yapılır.

> Yerel mod (JSON dosyası) Vercel'de çalışmaz: Vercel'in dosya sistemi kalıcı değildir. Canlı ortamda
> Supabase değişkenleri tanımlı olmalıdır; tanımlı değilse giriş ekranı kapalı kalır ve veri yazılamaz.

## 0. Plan seçimi (önerilen)

| Servis | Öneri | Neden |
| --- | --- | --- |
| Supabase | **Pro** (aylık $25'ten başlar) | Free planda dosya deposu 1 GB ve tek dosya yükleme sınırı 50 MB; 28×42 in @300 DPI baskı dosyaları bunu aşabilir. Free projeler bir hafta hareketsiz kalırsa duraklatılır. Denemek için Free ile başlanabilir. |
| Vercel | **Pro** ($20/ay) | Ticari bir işletme için kullanılacak. Hobby planın ticari kullanım koşullarını Vercel'in güncel kullanım şartlarından kontrol edin. |

Fiyatlar 2026-12-04'te supabase.com/pricing ve vercel.com/docs/plans/pro sayfalarından okunmuştur; değişebilir.

## 1. Supabase projesi

1. supabase.com → **New project**. Bölge: **East US (North Virginia)** (Vercel'in varsayılan `iad1` bölgesine yakın).
   Güçlü bir veritabanı şifresi seçin ve bir şifre yöneticisinde saklayın.
2. **SQL Editor**'de `supabase/migrations/` klasöründeki dosyaları **ada göre sırayla** çalıştırın:
   1. `20261203000001_init_schema.sql`
   2. `20261203000002_rls.sql`
   3. `20261204000001_integration_secrets.sql`
   4. `20261204000002_fee_schedule_us.sql`
   5. `20261205000001_research_production.sql` (Faz 2/3: araştırma, fırsat, üretim kataloğu, QC kısıtları)
   6. `20261206000001_multi_shop_figures.sql` (çoklu mağaza + 3D figür hattı)
   7. `20261207000001_mockup_engine.sql` (Faz 4: oda şablonları, mockup işleri/çıktıları, AI oda ve kaynak hash kısıtları)
   8. `20261208000001_listing_studio.sql` (Faz 5: ilan sürümü tag/başlık/durum kuralları, onay için geçerli doğrulama raporu, ürün başına tek ilan, yayın için kullanıcı şartı)
   9. `20261210000001_team_and_client_portal.sql` (ekip modül yetkileri, 3D müşterileri, müşteri siparişleri/kazançları, müşteri portalı RLS'i)
   10. `20261211000001_client_pricing.sql` (müşteri fiyat listesi; sipariş eklenirken ödenecek tutar veritabanında hesaplanır)

   Mevcut bir projeyi güncellerken yalnızca henüz çalıştırılmamış dosyaları çalıştırın; yeni migration **kod production'a çıkmadan önce** uygulanmalıdır.

   (Supabase CLI kullanıyorsanız: `supabase link --project-ref <ref>` ve `supabase db push` aynı işi yapar.)
3. **Authentication → Sign In / Providers → Email**: e-posta/şifre açık kalsın; **“Allow new users to sign up” kapatın**
   (panel herkese açık kayda kapalı olmalı).
4. Davet ve şifre sıfırlama: Supabase'in varsayılan e-postaları yeterlidir. Bağlantı Site URL'ye (adım 3.3) döner,
   giriş ekranı oturumu yakalar ve **Şifre belirle** ekranını açar. Özel SMTP kurulursa şablonlardaki bağlantı
   `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite` (sıfırlamada `type=recovery`) yapılabilir; bu yol da desteklenir.
   Ardından **Authentication → Users → Add user → Send invitation** ile kendi e-postanızı davet edin.
   E-postadaki bağlantı sizi **Şifre belirle** ekranına götürür; şifrenizi orada kendiniz seçersiniz.
   İlk girişte workspace ve varsayılan ayarlar (ABD Etsy ücretleri, ölçüler, malzemeler) otomatik oluşturulur ve bu kullanıcı **OWNER** olur.
   (Alternatif: **Create new user** ile şifreyi panelde girip **Auto Confirm User** işaretleyin.)
5. **Project Settings → API Keys**'ten üç değeri alın:
   - Project URL → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon` / **publishable** key → `NEXT_PUBLIC_SUPABASE_ANON_KEY` (tarayıcıya gitmesi güvenlidir; RLS korur)
   - `service_role` / **secret** key → `SUPABASE_SERVICE_ROLE_KEY` (**gizli**, yalnızca Vercel'e girilir)

## 2. Vercel ortam değişkenleri

Depo zaten Vercel'deki `etsy-listing-generator` projesine bağlı (PR önizlemeleri oluşuyor).
**Vercel → Project → Settings → Environment Variables**, ortam: **Production**:

| Değişken | Değer |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | 1.5'teki Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 1.5'teki anon/publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | 1.5'teki service_role/secret key (**Sensitive** işaretleyin) |
| `SECRETS_ENCRYPTION_KEY` | En az 32 karakter rastgele değer, ör. `openssl rand -base64 48` çıktısı (**Sensitive**). Bir kez belirleyin, **değiştirmeyin**: değişirse panelden girilen API anahtarları çözülemez ve yeniden girilmesi gerekir. |

Önizlemeler (Preview) aynı veritabanını kullanmasın istiyorsanız bu değişkenleri yalnızca Production'a ekleyin;
önizlemelerde giriş kapalı kalır. Claude, Etsy, Pinterest vb. anahtarları Vercel'e girmeniz **gerekmez**:
uygulama açıldıktan sonra **Ayarlar → Entegrasyonlar** ekranından girilir.

## 3. Yayına alma

1. GitHub'da PR'ı merge edin. Vercel, deponun varsayılan branch'inden (şu an `claude/etsy-listing-tool-1Oofx`)
   production dağıtımı yapar. İsterseniz GitHub'da varsayılan branch'i `main` olarak yeniden adlandırabilir ve
   Vercel → Settings → Git → Production Branch'i buna göre güncelleyebilirsiniz.
2. Değişkenleri ekledikten sonra Vercel → Deployments → son production dağıtımı → **Redeploy**.
3. Supabase → **Authentication → URL Configuration → Site URL**: Vercel production adresiniz
   (ör. `https://<proje>.vercel.app` veya özel alan adınız). Şifre sıfırlama e-postaları bu adrese yönlenir.
4. Uygulamayı açın, 1.4'teki kullanıcıyla giriş yapın, `/api/health` adresinin `"backend":"supabase"` döndürdüğünü kontrol edin.

## 4. Giriş sonrası

- **Ayarlar → Entegrasyonlar**: Claude API ve Etsy anahtarları hazır olduğunda buradan girilir.
- **Ayarlar → Üretim & ücretler**: ABD Etsy ücretleri varsayılan olarak yüklüdür (kaynak ve tarih kayıtlı).
  Mağaza son 365 günde $10.000 satışı geçtiğinde Offsite Ads oranını %12'ye düşürün.
- Ürün, ölçü ve malzeme bilgileri Printseekers belgeleri geldikçe doğrulanır.

## Ekip ve 3D müşteri portalı

- **Yönetim** (`/admin`, yalnızca sahip): ekibe e-postayla davet, rol (Sahip / Düzenleyici / İzleyici) ve modül yetkileri.
  Rol veritabanında yazma iznini belirler (RLS); modüller menüyü ve erişilebilen sayfaları (proxy + Server Action kontrolü).
- **3D müşterileri** (`/clients`, figür mağazası): müşteri kaydı, sipariş durumu/takip kodu, aylık kazanç + üretim payı,
  portal daveti. Müşteri kullanıcıları ekip üyesi değildir; giriş yaptıklarında `/portal`'a yönlenir ve RLS ile
  yalnızca kendi kayıtlarını görürler. Sipariş dosyası: Etsy Order Items / Orders CSV'si veya .xlsx.
- **Yeniden davet ve şifre**: Ana panel → Kullanıcılar & yetkiler'de hesap satırı açılınca davet yeniden gönderilir, elden iletilecek
  tek kullanımlık bağlantı oluşturulur ya da yeni şifre verilir. Mağaza sahibi kendi üyesine ve müşterisine yalnızca e-posta gönderebilir.
  Kullanıcı kendisi `/login/sifremi-unuttum` ile yeni bağlantı ister.
- Bağlantı ömrü Supabase'ten gelir (varsayılan 1 saat): Authentication → Sign In / Providers → Email → **Email OTP Expiration**
  (en çok 86400 saniye = 24 saat). Varsayılan e-posta servisi saatte çok az e-posta gönderir; sınır dolunca bağlantıyı elden iletin.
- Davet için Vercel'de `SUPABASE_SERVICE_ROLE_KEY` gerekir (yalnızca sunucuda kullanılır). Davet bağlantısı
  Supabase Auth → URL Configuration → Redirect URLs listesinde `https://<alan-adı>/login` olmalıdır; yoksa Site URL'ye düşer
  (o da çalışır).

## Bilinen sınırlamalar

- Vercel Functions istek gövdesi sınırı (~4.5 MB) nedeniyle büyük artwork dosyaları şu an Server Action ile
  yüklenemez. Supabase Storage'a doğrudan imzalı yükleme Faz 3'te eklenecek; o zamana kadar büyük baskı
  dosyaları için yerel mod kullanılabilir.
- Supabase modu şema ve RLS düzeyinde test edildi (PGlite); canlı bir Supabase projesine karşı uçtan uca test,
  proje oluşturulduktan sonra yapılacak.
