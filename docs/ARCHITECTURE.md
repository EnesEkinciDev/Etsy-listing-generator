# Mimari — Vesper Fern Studio OS

## 1. Genel bakış

```
┌──────────────────────────── Next.js 16 (Vercel) ────────────────────────────┐
│  App Router UI (TR)  ──►  Server Actions / Route Handlers  ──►  Services   │
│        │                         │  zod doğrulama, requireUser, audit       │
│        ▼                         ▼                                          │
│  src/components            src/lib/domain  (saf iş mantığı, test edilebilir)│
│                            src/lib/data    (Repository arayüzü)             │
│                            src/lib/storage (değiştirilemez dosyalar)        │
│                            src/lib/providers (Faz 2+: AI/Etsy/Pinterest…)   │
└──────────────┬──────────────────────────────┬───────────────────────────────┘
               │                              │ HTTPS + token (Faz 3+)
     ┌─────────▼─────────┐          ┌─────────▼──────────────┐
     │ Supabase           │          │ Python image worker    │
     │ Postgres + RLS     │◄────────►│ Pillow/OpenCV/NumPy    │
     │ Auth · Storage     │ service  │ QC, seam, compositing  │
     └────────────────────┘  role    └────────────────────────┘
```

- **Yerel mod:** Supabase ortam değişkenleri yoksa `LocalRepository` (JSON) + `LocalStorage` (disk) kullanılır. Tek yöneticili, geliştirme/deneme amaçlı.
- **Supabase modu:** Kullanıcı oturumuyla RLS altında çalışan `SupabaseRepository`. Worker'lar `service_role` kullanır; anahtar asla tarayıcıya gitmez.
- **Rendering:** Panel tamamen dinamiktir. Cache Components kapalı; oturumlu sayfalar `connection()` ile istek anında render edilir.

## 2. Modül bağımlılık haritası

Modüller tek başına çalışır; ortak veri tabanı ve `product_id + design_version` ile bağlanır. Oklar “veri kullanır” anlamındadır, zorunlu sıra değildir.

```
Brand & Production Settings ───────────────┬───────────────┬──────────────┐
                                            ▼               ▼              ▼
Market Intelligence ─► Keyword Intel ─► Opportunity Engine ─► Product Mgmt ◄── (manuel ürün)
Etsy Bestseller ───────┘   ▲                ▲                    │
Competitor Intel ──────────┘                │                    ├─► Design Studio ─► Print QC ─┐
Pinterest Trends ───────────────────────────┘                    │                              ▼
                                                                 ├─► Mockup Studio ◄── (yüklenen desen)
                                                                 ├─► Pricing & Profitability ◄── Supplier catalog
                                                                 ├─► Listing & SEO ◄── Mockups, Pricing, Claims
                                                                 ├─► Pinterest Marketing ◄── Mockups
                                                                 └─► Launch Mgmt (READY_TO_PUBLISH kapısı)
Sales import / Etsy stats ─► Sales Intelligence ─► Listing Optimization ─► Experiments
                                    │
                                    └─► Learning engine ─► Opportunity weights (backtest)
Automation Center ─► AI Agent Center (orchestrator) ─► tüm modüller (maliyet limitli)
Executive Dashboard ◄── orders, daily metrics, products, brief
```

## 3. Veritabanı

Şema: `supabase/migrations/20261203000001_init_schema.sql`, RLS: `…000002_rls.sql`. 44 tablo, hepsinde RLS açık.

Spesifikasyondaki 40 tabloya ek olarak: `workspaces`, `workspace_members` (çok kullanıcılı yetki), `fee_schedules` (ücret tablosu geçmişi), `production_specifications` doğrudan ürün/versiyona bağlı.

Temel tasarım kararları:

| Karar | Uygulama |
| --- | --- |
| Gerçek / demo / içe aktarılmış ayrımı | `data_origin` enum (`REAL`, `IMPORTED`, `DEMO`) |
| Gerçek / tahmini ayrımı | `is_estimate`, `estimates_provider`, `confidence` |
| Zaman serisi, üzerine yazma yok | `competitor_snapshots`, `keyword_metrics`, `daily_product_metrics`, `opportunity_scores`, `supplier_catalog.valid_from`, `fee_schedules` geçmişi |
| ORIGINAL dosya kilidi | `forbid_original_mutation()` tetikleyicisi + storage'da update/delete politikası yok |
| Denetim kaydı | `activity_logs` append-only tetikleyici |
| Seamless ≠ mural | `mural_no_repeat`, `seamless_has_repeat` check constraint'leri |
| Etsy tag limiti | `listing_tags.tag` 1–20 karakter, pozisyon 1–13 |
| Yayın / harcama onayı | `etsy_listings.published_by`, `marketing_campaigns.budget_approved_by` |
| İzlenebilirlik | `mockup_jobs.source_sha256`, `listing_versions.design_version`, `artwork_assets.parent_asset_id` |

RLS modeli: `is_workspace_member(ws)` okur, `can_write_workspace(ws)` (OWNER/EDITOR) yazar. Storage yolları `<workspace_id>/…` önekiyle korunur.

## 4. Entegrasyon yetenek matrisi (2026-12-03 itibarıyla)

| Kaynak / servis | Erişim yöntemi | Faz | Bugünkü durum | Erişim yoksa |
| --- | --- | --- | --- | --- |
| Etsy Open API v3 | OAuth 2.0 (PKCE), `listings_r/w`, `shops_r`, `transactions_r` | 2, 5 | Anahtar yok; Ayarlar → Entegrasyonlar'dan girilebilir | CSV import + manuel export paketi |
| Shopify Admin GraphQL | Client credentials, `write_products` | — | İstemci hazır; gerçek mağazayla denenmedi | Ürün CSV'si |
| Etsy Shop Stats / Ads | Seller panelinden CSV (API kapsamı sınırlı) | 7 | Analitik ekranında sipariş & günlük metrik CSV'si çalışıyor | — |
| Etsy public search | Yalnızca ToS'a uygun yöntemler; scraping yok | 2 | — | Manuel kayıt / üçüncü taraf CSV |
| eRank / Alura / EverBee / Marmalead | Kullanıcı CSV/XLSX export'u | 2 | — | Sağlayıcı metriği ayrı saklanır, tahmin olarak işaretlenir |
| Pinterest API v5 / Trends | OAuth; Trends herkese açık sayfa veya izinli API | 2, 6 | Bağlı değil | Manuel trend kaydı |
| Google Trends / Keyword Planner | Resmi araçlar / export | 2 | — | CSV |
| Printseekers | Shopify/Etsy uygulaması mevcut; herkese açık API doğrulanamadı | 5 | Bağlı değil | Teklif/CSV/manuel maliyet kataloğu |
| Claude API | Sunucu tarafı SDK, structured JSON | 2+ | Anahtar yok; panelden girilebilir | Agent'lar çalışmaz, UI bunu belirtir |
| Görsel üretim sağlayıcısı | Provider adapter (yapılandırılabilir) | 3, 4 | Seçilmedi | Kullanıcı kendi desenini yükler |
| Make.com | Webhook | 6, 8 | Bağlı değil | Dahili cron/kuyruk |
| Python worker | HTTPS + paylaşılan token | 3, 4 | Henüz yok | QC/mockup çalışmaz, DRAFT |

“Yapılandırıldı” rozeti yalnızca ortam değişkeninin varlığını gösterir; canlı bağlantı testi ilgili fazda eklenir.

## 5. Depo yapısı

```
.
├── CLAUDE.md · README.md · AGENTS.md · .env.example
├── docs/                         # bu dokümanlar
├── supabase/migrations/          # şema + RLS
├── src/
│   ├── proxy.ts                  # Next 16 proxy: oturum yönlendirme + Supabase çerez yenileme
│   ├── app/
│   │   ├── login/                # giriş
│   │   ├── (app)/                # oturumlu panel: /, products, pricing, analytics, settings, modüller
│   │   ├── actions/              # Server Actions (zod + requireUser + audit)
│   │   └── api/                  # health, artwork dosya servisi, CSV export
│   ├── components/               # ui/, shell/, charts/, products/, formlar
│   └── lib/
│       ├── domain/               # scoring, pricing, etsy-validation, print-resolution, metrics, readiness, defaults, types
│       ├── data/                 # repository arayüzü, local, supabase, demo
│       ├── storage/              # LocalStorage, SupabaseStorage
│       ├── auth/ · config/ · supabase/ · csv/ · services/
├── tests/
│   ├── unit/                     # vitest
│   ├── db/                       # PGlite migration + RLS testleri
│   └── e2e/smoke.mjs             # Playwright duman testi
├── workers/image/ (Faz 3)        # Python: QC, seam, compositing
└── legacy/listing-generator/     # eski Gradio uygulaması
```

## 6. Güvenlik

- Tüm Server Action'lar ve route handler'lar oturumu sunucuda doğrular (`requireUser` / `getSessionUser`); proxy yalnızca iyimser yönlendirmedir.
- Gizli anahtarlar `server-only` modülünde; e2e testi HTML ve JS paketlerinde anahtar sızıntısını kontrol eder.
- **Panelden girilen entegrasyon anahtarları** (`src/lib/integrations`, `src/lib/secrets`): AES-256-GCM, anahtar `SECRETS_ENCRYPTION_KEY`'den (yoksa `AUTH_SECRET`) HKDF ile türetilir, alan adı AAD olarak bağlanır. Yerel modda `DATA_DIR/secrets.json` (0600), Supabase modunda `integration_secrets` tablosu (RLS açık, politika yok → yalnızca sunucudaki service_role erişir; yazma/silme yalnızca workspace OWNER). Arayüze yalnızca maske (`••••abcd`) gider; aktivite kaydına yalnızca alan adları yazılır. Çözümleme sırası: panel → ortam değişkeni → yok. `requireIntegration()` anahtar yoksa hata fırlatmaz, “anahtar girilmedi” mesajı döner.
- Yerel mod: HMAC imzalı httpOnly çerez, sabit zamanlı şifre karşılaştırması, basit deneme sınırlayıcı.
- CSV export formül enjeksiyonuna karşı korunur; dosya yolları dizin dışına çıkamaz.
- Güvenlik başlıkları: `nosniff`, `DENY` frame, `strict-origin-when-cross-origin`.

## 7. Ortam yapılandırması

Tüm değişkenler `.env.example` içinde açıklamalı. `src/lib/config/env.ts` zod ile doğrular; geçersiz değer uygulamayı açık bir hata mesajıyla durdurur.

## 8. Teknoloji kararları ve varsayımlar

| Karar | Neden |
| --- | --- |
| Next.js 16.5 / React 19.3 / Tailwind 4.3 | Spesifikasyon; kurulum anındaki güncel kararlı sürümler |
| shadcn/ui yerine aynı desende yerel bileşenler (`src/components/ui`) | Faz 1 için az bağımlılık; shadcn bileşenleri sonradan aynı API ile eklenebilir |
| Recharts 3 | Spesifikasyon |
| zod 4 | Request validation |
| sharp | Yüklemede piksel boyutu ve renk uzayı okuma (dosya değiştirilmez) |
| PGlite (dev) | Migration ve RLS'i CI'da gerçek Postgres ile test etmek |
| Yerel JSON modu | Supabase hesabı olmadan çalışan, dürüst bir geliştirme modu |
