# CLAUDE.md — Craftspire (eski adı: Vesper Fern Studio OS)

Bu depo **Craftspire**'ın kaynak kodudur (ürün markası tek yerde: `src/lib/config/brand.ts`): Etsy ve üretim işletmeleri için çok mağazalı
yönetim platformu. İlk kiracısı **Vesper Fern Art Co.** (Etsy: VesperFernArtCo, üretim partneri Printseekers, ana pazar ABD) duvar kâğıdı mağazasıdır. Ayrıntılı spesifikasyon: `docs/` klasörü.

Çoklu mağaza: her Etsy mağazası ayrı bir workspace'tir (`src/lib/data/shops.ts`, iş modeli `WALLPAPER_POD | FIGURE_3D`).
İkinci mağaza **MinorDeitiesUS** fiziksel 3D baskı figür satar; figür mantığı `src/lib/domain/figures.ts`.
Platform figür önceliklidir; ürün çeşitliliği figür çeşididir (`FIGURE_KINDS`: büst, diorama…), genel ürün tipi yoktur. Ürünler satış kanallarına
`src/lib/domain/channels.ts` ortak biçimiyle gider (Etsy, Shopify, diğer).
Depoya her zaman `getRepository()` ile erişin: etkin mağazaya bağlıdır. Ürün tipi mağazanın iş modeline uymalıdır.

@AGENTS.md

## Dil
- Yönetim paneli, kod yorumları, hata mesajları ve kullanıcı iletişimi: **Türkçe**.
- Etsy başlık/açıklama/tag/alt text ve Pinterest içerikleri: **doğal ABD İngilizcesi**, inç ve ABD dekorasyon terminolojisi.

## Komutlar
```bash
npm run dev          # geliştirme sunucusu (localhost:3000)
npm run typecheck    # next typegen + tsc
npm run lint
npm test             # vitest: birim + PGlite migration testleri
npm run build
npm run test:e2e     # çalışan sunucuya karşı Playwright duman testi (bkz. README)
```

## Mimari kuralları (pazarlık konusu değil)
1. **Demo ≠ gerçek.** Her satış/metrik/ürün kaydı `origin` taşır (`REAL | IMPORTED | DEMO`). Demo veri varsayılan olarak hesaplamalara girmez; gösterildiğinde kırmızı bant zorunludur.
2. **Veri yoksa `null`.** Eksik metrik asla `0` ile doldurulmaz. Skor motorunda eksik faktör yeniden normalize edilir ve `provisional` işaretlenir.
3. **ORIGINAL artwork değiştirilemez.** Yükleme `wx`/`upsert:false`; DB tetikleyicisi update/delete'i engeller. Mockup ve tüm türev dosyalar kaynak SHA-256'yı kaydeder.
4. **Seamless ve mural karışmaz.** DB check constraint + zod doğrulaması.
5. **Doğrulanmamış iddia müşteriye gitmez.** `findUnverifiedClaims()` ve `verification_status` alanları.
6. **Yayın ve harcama kullanıcı onayı ister.** `requiresUserApproval()`; Etsy API olmadan sistem yayın yapmış gibi davranmaz.
7. **Gizli anahtarlar yalnızca sunucuda.** `src/lib/config/env.ts` `server-only`; `NEXT_PUBLIC_` önekine gizli değer konmaz. Panelden girilen entegrasyon anahtarlarına yalnızca `getIntegrationValue()` / `requireIntegration()` ile erişilir; arayüze sadece maske gider.
8. **Ücretler sabit kodlanmaz.** `fee_schedules` + doğrulama durumu.
9. **Her Server Action** `requireUser()` (dolaylı: `getRepository()`) + zod doğrulaması + `audit()` çağırır.
10. **İşlevsiz buton yok.** Henüz gelmeyen modüller `PlannedModule` ile kapsamını anlatır.

## Next.js 16 notları
- Middleware → `src/proxy.ts` (`export function proxy`).
- `PageProps<"/route">`, `LayoutProps`, `RouteContext` global tipleri `next typegen` ile üretilir.
- Cache Components kapalı; oturumlu sayfalar `connection()` ile dinamik.
- Kod yazmadan önce `node_modules/next/dist/docs/` içindeki ilgili rehberi okuyun.

## Klasör haritası
- `src/lib/domain/` — saf iş mantığı (skor, fiyat, Etsy doğrulama, DPI, metrikler, hazırlık). UI/DB bağımsız, %100 test edilebilir.
- `src/lib/data/` — `Repository` arayüzü; `LocalRepository` (JSON, geliştirme) ve `SupabaseRepository` (RLS).
- `src/lib/storage/` — değiştirilemez dosya deposu (yerel / Supabase Storage).
- `src/app/(app)/` — oturumlu panel sayfaları; `src/app/actions/` — Server Actions.
- `supabase/migrations/` — şema + RLS. `tests/db` bunları PGlite'ta uygular.
- `legacy/listing-generator/` — eski Gradio/Groq ilan üreticisi (dokunulmadı; promptları Faz 5'te referans).

## Faz durumu
Bkz. `docs/DEVELOPMENT_ROADMAP.md`. Bir fazı “tamam” saymak için: çalışan özellik + test + rapor.
