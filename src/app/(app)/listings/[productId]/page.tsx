import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { approveListingAction, generateListingAction, improveListingWithAiAction, saveListingAction } from "@/app/actions/listings";
import { StatusBadge } from "@/components/badges";
import { CopyButton } from "@/components/design/copy-button";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Card, CardHeader, EmptyState, Field, Input, Notice, PageHeader, Textarea } from "@/components/ui";
import { getTextProviderStatuses } from "@/lib/ai/text";
import { getRepository } from "@/lib/data";
import { GALLERY_SLOT_INFO, galleryReadyCount } from "@/lib/domain/gallery";
import { LISTING_VERSION_STATUS_LABELS } from "@/lib/domain/listing-records";
import { isFigureType, isWallpaperType } from "@/lib/domain/shops";
import { PRODUCT_TYPE_LABELS } from "@/lib/domain/types";
import { loadListingContext, pickSourceArtwork } from "@/lib/services/listing-context";
import { WallpaperCommandPanel } from "@/components/listings/wallpaper-commands";
import { composeAllWallpaperPrompts, wallpaperPlaybook } from "@/lib/domain/wallpaper-playbook";

export const metadata = { title: "İlan" };

const slotTone = { READY: "green", GENERATED: "green", DRAFT: "amber", MISSING: "burgundy" } as const;
const slotLabel = { READY: "Hazır", GENERATED: "Programatik", DRAFT: "Taslak mockup", MISSING: "Eksik" } as const;

export default async function ListingProductPage({ params, searchParams }: PageProps<"/listings/[productId]">) {
  const { productId } = await params;
  const sp = await searchParams;
  const repo = await getRepository();
  const product = await repo.getProduct(productId);
  if (!product) notFound();
  // Figür ilanları ürün sayfasındaki figür ilan sekmesinde üretilir
  if (isFigureType(product.productType)) redirect(`/products/${productId}?tab=listing`);
  if (!isWallpaperType(product.productType)) redirect(`/products/${productId}?tab=details`);
  const [listing] = await repo.list("etsyListings", { where: { productId }, limit: 1 });
  const versions = listing ? await repo.list("listingVersions", { where: { listingId: listing.id }, limit: 100 }) : [];
  const v = versions.find((x) => String(x.version) === sp.v) ?? versions[0] ?? null;
  const [ctx, providers] = await Promise.all([loadListingContext(repo, product), getTextProviderStatuses()]);
  const readyProviders = providers.filter((p) => p.configured);
  const report = v && "issues" in v.validationReport ? v.validationReport : null;
  const gallery = ctx.gallery;
  const brand = await repo.getBrandSettings();
  const playbook = wallpaperPlaybook(brand.wallpaperPlaybookVersion);
  const source = pickSourceArtwork(ctx.artwork, product.designVersion);
  const prompts = playbook.systemMessage
    ? composeAllWallpaperPrompts(
        {
          name: product.name,
          sku: product.sku,
          productType: product.productType,
          repeatType: ctx.input.repeatType,
          repeatWidthIn: ctx.input.repeatWidthIn,
          repeatHeightIn: ctx.input.repeatHeightIn,
          primaryKeyword: ctx.input.primaryKeyword,
          designStyle: ctx.input.designStyle,
          targetRoom: ctx.input.targetRoom,
          motifs: ctx.input.motifs,
          paletteNames: ctx.input.paletteNames,
          background: ctx.input.background,
          physicalScale: ctx.input.physicalScale,
          designVersion: product.designVersion,
          sourceFile: source?.fileName ?? null,
          sizes: ctx.usedSizes.map((s) => ({ label: s.label, verified: s.verification === "VERIFIED" })),
          materials: ctx.usedMaterials.map((m) => ({ name: m.name, verified: m.verification === "VERIFIED" })),
          hasSample: ctx.hasSample,
          listing: v ? { title: v.title, tags: v.tags, description: v.description } : null,
        },
        playbook.version,
      )
    : [];

  return (
    <div className="max-w-7xl">
      <PageHeader
        title={product.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono">{product.sku}</span> · {PRODUCT_TYPE_LABELS[product.productType]} · Design v{product.designVersion}
            <StatusBadge status={product.status} />
            {listing && <Badge>{listing.state === "LOCAL_DRAFT" ? "Yerel taslak (Etsy'de değil)" : listing.state}</Badge>}
          </span>
        }
        action={
          <div className="flex items-center gap-3 text-sm">
            <Link href={`/mockup-studio/${productId}`} className="text-teal hover:underline">
              Mockup stüdyosu
            </Link>
            <Link href="/listings" className="text-teal hover:underline">
              ← İlanlar
            </Link>
          </div>
        }
      />

      <div className="mb-6 grid gap-4 md:grid-cols-3 text-sm">
        <Notice tone={ctx.verifiedMaterials.length ? "green" : "amber"} title={`Doğrulanmış malzeme: ${ctx.verifiedMaterials.length}/${ctx.usedMaterials.length}`}>
          {ctx.usedMaterials.length === 0 ? "Ürüne varyasyon eklenmemiş." : "Yalnızca doğrulanmış malzemeler ve belgeli iddiaları müşteri metnine girer."}
        </Notice>
        <Notice tone={ctx.verifiedSizes.length ? "green" : "amber"} title={`Doğrulanmış ölçü: ${ctx.verifiedSizes.length}/${ctx.usedSizes.length}`}>
          Ölçü tablosu ve ölçü rehberi kartı yalnızca doğrulanmış ölçülerle üretilir.
        </Notice>
        <Notice tone={galleryReadyCount(gallery) >= 6 ? "green" : "amber"} title={`Galeri: ${galleryReadyCount(gallery)}/${gallery.length} slot hazır`}>
          Eksik slotlar export raporunda listelenir.
        </Notice>
      </div>

      <Card>
        <CardHeader
          title={v ? `İlan v${v.version}` : "İlan"}
          description="Kural motoru (aynı girdi → aynı çıktı) veya AI. Her kayıt yeni sürüm oluşturur ve doğrulama her seferinde yeniden çalışır."
          action={
            <div className="flex flex-wrap items-center gap-3">
              <ActionForm action={generateListingAction.bind(null, productId)} submitLabel={v ? "Veriden yeniden oluştur" : "İlan oluştur"} className="flex items-center gap-3" variant="secondary" resetOnSuccess={false}>
                {null}
              </ActionForm>
              {readyProviders.length > 0 && (
                <ActionForm action={improveListingWithAiAction.bind(null, productId)} submitLabel="AI ile oluştur" className="flex items-center gap-3" resetOnSuccess={false}>
                  {null}
                </ActionForm>
              )}
            </div>
          }
        />
        <div className="border-b border-line px-5 py-3 text-xs text-muted" data-testid="ai-providers">
          {readyProviders.length === 0 ? (
            <>
              AI metin sağlayıcısı bağlı değil. <Link href="/settings/integrations" className="text-teal hover:underline">Ayarlar → Entegrasyonlar</Link>&apos;dan ücretsiz Google Gemini
              anahtarı eklendiğinde “AI ile oluştur” açılır.
            </>
          ) : (
            <>
              AI sırası:{" "}
              {readyProviders.map((p, k) => (
                <span key={p.id}>
                  {k > 0 && " → "}
                  {p.label} <span className="font-mono">({p.model})</span>
                  {!p.free && " · ücretli"}
                </span>
              ))}
              . AI başlığı, 13 tag&apos;i ve açıklama girişini yazar; malzeme, ölçü ve uyarı bölümleri doğrulanmış veriden gelir. Sağlayıcılara yalnızca ürün bilgisi gönderilir.
            </>
          )}
        </div>
        {!v ? (
          <EmptyState title="Henüz ilan yok">Brief, varyasyonlar ve mockup&apos;lar hazırsa “İlan oluştur” ile başlayın.</EmptyState>
        ) : (
          <div className="grid gap-6 p-5 xl:grid-cols-5">
            <div className="xl:col-span-3">
              <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
                <Badge tone={v.status === "APPROVED" ? "green" : v.status === "VALIDATED" ? "amber" : "neutral"} data-testid="listing-status">
                  {LISTING_VERSION_STATUS_LABELS[v.status]}
                </Badge>
                <span className="text-muted">
                  {v.generator === "manual-edit" ? "Elle düzenlendi" : v.generator.startsWith("ai:") ? `AI: ${v.generator.split(":").slice(1, 2).join("")} (${v.generator.split(":").slice(2).join(":")})` : "Motor çıktısı"} · {new Date(v.createdAt).toLocaleString("tr-TR")}
                </span>
              </div>
              <ActionForm action={saveListingAction.bind(null, productId, v.id)} submitLabel="Yeni sürüm olarak kaydet" className="grid gap-3" resetOnSuccess={false}>
                <Field label={`Başlık (${[...v.title].length}/140)`} htmlFor="l-title">
                  <Input id="l-title" name="title" defaultValue={v.title} maxLength={140} />
                </Field>
                <Field label="Birincil keyword" htmlFor="l-pk">
                  <Input id="l-pk" name="primaryKeyword" defaultValue={v.primaryKeyword ?? ""} />
                </Field>
                <Field label={`Tag'ler (${v.tags.length}/13) — virgül veya satırla ayırın, en fazla 20 karakter`} htmlFor="l-tags">
                  <Textarea id="l-tags" name="tags" rows={3} defaultValue={v.tags.join(", ")} />
                </Field>
                <ul className="flex flex-wrap gap-1 text-xs" data-testid="tag-lengths">
                  {v.tags.map((t) => (
                    <li key={t} className={`rounded border px-1.5 py-0.5 ${[...t].length > 20 ? "border-burgundy text-burgundy" : "border-line"}`}>
                      {t} <span className="text-muted">{[...t].length}</span>
                    </li>
                  ))}
                </ul>
                <Field label="Açıklama (EN)" htmlFor="l-desc">
                  <Textarea id="l-desc" name="description" rows={18} defaultValue={v.description} className="font-mono text-xs" />
                </Field>
                <Field label="Alt text'ler (her satır bir galeri slotu, sırayla)" htmlFor="l-alt">
                  <Textarea id="l-alt" name="altTexts" rows={8} defaultValue={v.altTexts.join("\n")} className="text-xs" />
                </Field>
              </ActionForm>
            </div>

            <div className="space-y-5 xl:col-span-2">
              <div className="rounded-md border border-line p-4" data-testid="validation-report">
                <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">
                  Doğrulama raporu {report && (report.valid ? <Badge tone="green">Geçti</Badge> : <Badge tone="burgundy">Hata var</Badge>)}
                </p>
                {report && report.issues.length === 0 && <p className="text-sm">Sorun bulunmadı.</p>}
                <ul className="space-y-1 text-xs">
                  {report?.issues.map((i, k) => (
                    <li key={k} className={i.level === "error" ? "text-burgundy" : i.level === "warn" ? "text-[#7a5300]" : "text-muted"}>
                      {i.level === "error" ? "✕" : "!"} <span className="font-medium">{i.field}</span>: {i.message}
                    </li>
                  ))}
                </ul>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  {v.status !== "APPROVED" && (
                    <ActionForm action={approveListingAction.bind(null, productId, v.id)} submitLabel="İlanı onayla" className="flex flex-wrap items-center gap-3" resetOnSuccess={false}>
                      {null}
                    </ActionForm>
                  )}
                  {v.status !== "DRAFT" ? (
                    <a className="text-sm text-teal hover:underline" href={`/api/listings/versions/${v.id}/export`} data-testid="listing-export">
                      Export paketi (ZIP){v.status === "APPROVED" ? "" : " · DRAFT"}
                    </a>
                  ) : (
                    <span className="text-xs text-muted">Doğrulama hataları giderilmeden export edilemez.</span>
                  )}
                </div>
              </div>

              <div className="rounded-md border border-line p-4 text-xs">
                <p className="mb-2 font-medium uppercase tracking-wide text-muted">Attribute ve kategori</p>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
                  {Object.entries(v.attributes).map(([a, b]) => (
                    <div key={a} className="contents">
                      <dt className="text-muted">{a}</dt>
                      <dd>{b}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-2">
                  <span className="text-muted">Kategori önerisi:</span> {v.category}
                </p>
                <p className="mt-1 text-muted">Varyasyon: {v.variations.join(" · ")}</p>
                {v.personalization && <p className="mt-1 text-muted">Kişiselleştirme: {v.personalization}</p>}
              </div>

              <div className="rounded-md border border-line p-4 text-xs">
                <p className="mb-2 font-medium uppercase tracking-wide text-muted">SEO stratejisi ve farklılaşma</p>
                <ul className="list-disc space-y-0.5 pl-4">
                  {[...v.seoStrategy, ...v.differentiation.map((d) => `Farklılaşma: ${d}`)].map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
                {v.secondaryKeywords.length > 0 && <p className="mt-2 text-muted">İkincil keyword&apos;ler: {v.secondaryKeywords.join(", ")}</p>}
              </div>

              <div className="rounded-md border border-line p-4 text-xs">
                <p className="mb-2 font-medium uppercase tracking-wide text-muted">Pinterest</p>
                {v.pinterest.map((p) => (
                  <div key={p.title} className="mb-2">
                    <p className="flex items-center justify-between gap-2 font-medium">
                      {p.title} <CopyButton text={`${p.title}\n${p.description}`} />
                    </p>
                    <p className="text-muted">{p.description}</p>
                  </div>
                ))}
              </div>

              {versions.length > 1 && (
                <div className="text-xs">
                  <p className="mb-1 font-medium uppercase tracking-wide text-muted">Sürümler</p>
                  <ul className="flex flex-wrap gap-2">
                    {versions.map((x) => (
                      <li key={x.id}>
                        <Link href={`/listings/${productId}?v=${x.version}`} className={x.id === v.id ? "font-medium" : "text-teal hover:underline"}>
                          v{x.version} · {LISTING_VERSION_STATUS_LABELS[x.status]}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}
      </Card>

      <Card className="mt-6">
        <CardHeader title="Galeri planı" description="Varsayılan 8 slot; her görselin amacı farklı. Teknik kartlar gerçek metin katmanıyla ve yalnızca doğrulanmış veriyle üretilir. Gerçek fotoğraf gerektiren slot yapay görselle doldurulmaz." />
        <ol className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4" data-testid="gallery-plan">
          {gallery.map((g) => {
            const info = GALLERY_SLOT_INFO[g.slot];
            const src = g.mockupId ? `/api/mockups/${g.mockupId}` : g.generated ? `/api/listings/${productId}/cards/${g.generated}` : null;
            return (
              <li key={g.slot} className="space-y-1 text-xs" data-slot={g.slot} data-slot-status={g.status}>
                <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded border border-line bg-ivory">
                  {/* eslint-disable-next-line @next/next/no-img-element -- yetkili rotadan galeri görseli */}
                  {src ? <img src={src} alt={info.label} className="h-full w-full object-cover" loading="lazy" /> : <span className="px-3 text-center text-muted">{g.note}</span>}
                </div>
                <p className="font-medium">{info.label}</p>
                <p className="text-muted">{info.purpose}</p>
                <Badge tone={slotTone[g.status]}>{slotLabel[g.status]}</Badge>
                {g.note && src && <p className="text-muted">{g.note}</p>}
              </li>
            );
          })}
        </ol>
      </Card>

      {prompts.length > 0 && (
        <Card className="mt-6">
          <CardHeader
            title="Vesper Fern promptları (kural seti)"
            description="Bir prompt seçin: ana talimat, prompt ve bu ürünün kartı tek metin olur; köşeli parantezler ürün verisiyle doldurulur. Gemini veya Claude'a yapıştırın. Sürüm AI promptları sayfasından seçilir."
            action={<Badge tone="teal">{playbook.version}</Badge>}
          />
          <WallpaperCommandPanel prompts={prompts} />
        </Card>
      )}
    </div>
  );
}
