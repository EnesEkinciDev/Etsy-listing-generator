import Link from "next/link";
import { notFound } from "next/navigation";
import { changeStatusAction, deleteVariantAction, saveVariantAction, updateProductAction, uploadArtworkAction } from "@/app/actions/products";
import { OriginBadge, QcBadge, StatusBadge, VerificationBadge } from "@/components/badges";
import { ArtworkUploadForm, StatusForm, VariantForm } from "@/components/products/detail-forms";
import { ProductForm } from "@/components/products/product-form";
import { Badge, Button, Card, CardHeader, EmptyState, Notice, PageHeader } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { priceVariants } from "@/lib/domain/pricing";
import { checkResolution } from "@/lib/domain/print-resolution";
import { PRODUCT_TYPE_LABELS, REPEAT_TYPE_LABELS, SIZE_KIND_LABELS } from "@/lib/domain/types";
import { cn } from "@/lib/cn";
import { MOCKUP_STATUS_LABELS } from "@/lib/domain/mockup-records";
import { FigureIdentityTab, FigureListingTab, FigurePricingTab, FigureReadinessCard, FigureVariantsTab } from "@/components/figures/figure-product";
import { getActiveShop } from "@/lib/data/shops";
import { isFigureType, sellableTypesFor } from "@/lib/domain/shops";
import { figureReadiness } from "@/lib/services/figures";
import { getTextProviderStatuses } from "@/lib/ai/text";
import { ProductChannelsTab } from "@/components/channels/product-channels";
import { GeneralDetailsTab, GeneralVariantsTab } from "@/components/products/general-product";

/** Serbest çeşitler (tişört, kupa, lamba…): müşteri metni, seçenek × fiyat ve kanallar. */
const GENERAL_TABS = [
  ["overview", "Genel", 1],
  ["details", "Ürün bilgisi", 1],
  ["variants", "Varyasyonlar", 1],
  ["channels", "Kanallar", 1],
  ["activity", "Aktivite", 1],
] as const;

/** 3D figür ürünleri: desen/mockup/baskı QC yerine figür bilgisi, boy × bitiş maliyeti ve ilan taslağı. */
const FIGURE_TABS = [
  ["overview", "Genel", 1],
  ["figure", "Figür bilgisi", 1],
  ["variants", "Varyasyonlar", 1],
  ["pricing", "Fiyat", 1],
  ["listing", "İlan", 1],
  ["channels", "Kanallar", 1],
  ["research", "Araştırma", 1],
  ["analytics", "Analitik", 7],
  ["activity", "Aktivite", 1],
] as const;
import { LISTING_VERSION_STATUS_LABELS } from "@/lib/domain/listing-records";

const TABS = [
  ["overview", "Genel", 1],
  ["research", "Araştırma", 1],
  ["design", "Tasarım", 1],
  ["mockups", "Mockup", 1],
  ["listing", "İlan", 1],
  ["variants", "Varyasyonlar", 1],
  ["pricing", "Fiyat", 1],
  ["channels", "Kanallar", 1],
  ["pinterest", "Pinterest", 6],
  ["analytics", "Analitik", 7],
  ["qc", "Kalite kontrol", 1],
  ["activity", "Aktivite", 1],
] as const;

const usd = (n: number | null | undefined) => (n === null || n === undefined ? "—" : n.toLocaleString("en-US", { style: "currency", currency: "USD" }));

export default async function ProductDetailPage({ params, searchParams }: PageProps<"/products/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const repo = await getRepository();
  const product = await repo.getProduct(id);
  if (!product) notFound();
  const figure = isFigureType(product.productType);
  const general = product.productType === "GENERAL";
  const tabs: readonly (readonly [string, string, number])[] = general ? GENERAL_TABS : figure ? FIGURE_TABS : TABS;
  const tab = (tabs.find(([k]) => k === sp.tab)?.[0] ?? "overview") as (typeof TABS)[number][0] | (typeof FIGURE_TABS)[number][0] | (typeof GENERAL_TABS)[number][0];
  const shop = await getActiveShop();
  const fig = figure ? await figureReadiness(repo, product) : null;

  const [collections, variants, materials, sizes, artwork, activity, fees, brand, opportunities, qcResults, mockups, listings] = await Promise.all([
    repo.listCollections(),
    repo.listVariants(id),
    repo.listMaterials(),
    repo.listSizes(),
    repo.listArtwork(id),
    repo.listActivity({ entityId: id, limit: 30 }),
    repo.getActiveFeeSchedule(),
    repo.getBrandSettings(),
    tab === "research" ? repo.list("opportunities", { where: { productId: id } }) : Promise.resolve([]),
    tab === "qc" ? repo.list("qcResults", { where: { productId: id }, limit: 100 }) : Promise.resolve([]),
    tab === "mockups" ? repo.list("mockupAssets", { where: { productId: id }, limit: 100 }) : Promise.resolve([]),
    !figure && tab === "listing" ? repo.list("etsyListings", { where: { productId: id }, limit: 1 }) : Promise.resolve([]),
  ]);
  const listingVersions = listings[0] ? await repo.list("listingVersions", { where: { listingId: listings[0].id }, limit: 20 }) : [];
  const matName = new Map(materials.map((m) => [m.id, m]));
  const sizeName = new Map(sizes.map((s) => [s.id, s]));
  const phase = tabs.find(([k]) => k === tab)![2];

  return (
    <div>
      <PageHeader
        title={product.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono">{product.sku}</span>· {PRODUCT_TYPE_LABELS[product.productType]}
            {!figure && !general && ` · Design v${product.designVersion}`}
            <StatusBadge status={product.status} />
            {!general && <QcBadge status={product.qcStatus} />}
            <OriginBadge origin={product.origin} />
          </span>
        }
        action={
          <Link href="/products" className="text-sm text-teal hover:underline">
            ← Ürünler
          </Link>
        }
      />
      <nav className="mb-5 flex flex-wrap gap-1 border-b border-line" aria-label="Ürün sekmeleri">
        {tabs.map(([key, label, p]) => (
          <Link
            key={key}
            href={`/products/${id}?tab=${key}`}
            className={cn("-mb-px border-b-2 px-3 py-2 text-sm", tab === key ? "border-gold font-medium" : "border-transparent text-muted hover:text-charcoal")}
          >
            {label}
            {p > 1 && <span className="ml-1 text-[10px] text-muted">F{p}</span>}
          </Link>
        ))}
      </nav>

      {phase > 1 && (
        <Card>
          <EmptyState title={`Bu sekme Faz ${phase}'te geliştirilecek`}>
            Bu ürünün {tabs.find(([k]) => k === tab)![1].toLowerCase()} verileri, ilgili modül tamamlandığında aynı Product ID ({product.sku}) ve Design
            Version (v{product.designVersion}) üzerinden burada görünecek. Yol haritası: docs/DEVELOPMENT_ROADMAP.md
          </EmptyState>
        </Card>
      )}

      {tab === "overview" && (
        <div className="grid gap-6 xl:grid-cols-3">
          <Card className="p-6 xl:col-span-2">
            <ProductForm
              action={updateProductAction.bind(null, id)}
              collections={collections}
              product={product}
              productTypes={general ? ["GENERAL"] : sellableTypesFor(shop.businessType).filter((t) => t !== "GENERAL")}
              submitLabel="Değişiklikleri kaydet"
            />
          </Card>
          <div className="space-y-6">
            <Card className="p-5">
              <StatusForm action={changeStatusAction.bind(null, id)} current={product.status} etsyListingId={product.etsyListingId} />
            </Card>
            {fig && <FigureReadinessCard data={fig} />}
            {!figure && !general && (
            <Card className="p-5 text-sm">
              <dl className="grid grid-cols-2 gap-2">
                <dt className="text-muted">Tekrar</dt>
                <dd>
                  {product.repeatType ? REPEAT_TYPE_LABELS[product.repeatType] : "—"}
                  {product.repeatWidthIn && ` · ${product.repeatWidthIn} × ${product.repeatHeightIn} in`}
                </dd>
                <dt className="text-muted">Etsy listing</dt>
                <dd>{product.etsyListingId ?? "—"}</dd>
                <dt className="text-muted">Fırsat skoru</dt>
                <dd>{product.opportunityScore ?? "Skorlanmadı"}</dd>
                <dt className="text-muted">Veri güveni</dt>
                <dd>{product.dataConfidence ?? "—"}</dd>
              </dl>
            </Card>
            )}
          </div>
        </div>
      )}

      {tab === "research" && (
        <Card>
          <CardHeader title="Bağlı ürün fırsatları" description="Skor ve kanıtlar fırsat kaydında tutulur." />
          {opportunities.length === 0 ? (
            <EmptyState title="Bu ürün bir fırsattan oluşturulmadı" action={<Link className="text-sm text-teal underline" href="/opportunities">Ürün fikirleri</Link>} />
          ) : (
            <ul className="divide-y divide-line text-sm">
              {opportunities.map((o) => (
                <li key={o.id} className="px-5 py-3">
                  <Link className="text-teal hover:underline" href={`/opportunities/${o.id}`}>
                    {o.concept}
                  </Link>{" "}
                  <span className="text-xs text-muted">{o.marketEvidence.length} kanıt</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {tab === "qc" && (
        <Card>
          <CardHeader
            title="Baskı kalite kontrolü"
            description="Kontroller Tasarım stüdyosu'da çalıştırılır; geçmiş burada listelenir."
            action={<Link className="text-sm text-teal underline" href={`/design-studio/${id}`}>Tasarım stüdyosu&apos;da aç</Link>}
          />
          {qcResults.length === 0 ? (
            <EmptyState title="QC kaydı yok" />
          ) : (
            <table className="w-full text-sm">
              <tbody className="divide-y divide-line">
                {qcResults.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2 text-xs text-muted">{new Date(r.checkedAt).toLocaleString("tr-TR")}</td>
                    <td className="px-4 py-2 font-mono text-xs">{r.checkName}</td>
                    <td className="px-4 py-2">
                      {r.passed === true ? <Badge tone="green">Geçti</Badge> : r.passed === false ? <Badge tone="burgundy">Kaldı</Badge> : <Badge tone="amber">Kontrol et</Badge>}
                    </td>
                    <td className="px-4 py-2 text-xs text-muted">{r.score !== null ? `${r.score}/100` : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {tab === "mockups" && (
        <Card>
          <CardHeader
            title="Mockup'lar"
            description="Orijinal desenin oda görseline deterministik yerleştirilmesi. Üretim, görsel kontrol ve export Mockup stüdyosu'dadır."
            action={
              <Link href={`/mockup-studio/${id}`} className="text-sm text-teal hover:underline">
                Mockup stüdyosu&apos;da aç →
              </Link>
            }
          />
          {mockups.filter((m) => m.status !== "ARCHIVED").length === 0 ? (
            <EmptyState title="Henüz mockup yok" />
          ) : (
            <ul className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
              {mockups
                .filter((m) => m.status !== "ARCHIVED")
                .map((m) => (
                  <li key={m.id} className="space-y-1 text-xs">
                    {/* eslint-disable-next-line @next/next/no-img-element -- yetkili API rotasından mockup */}
                    <img src={`/api/mockups/${m.id}`} alt={`${m.role} mockup`} className="w-full rounded border border-line" loading="lazy" />
                    <div className="flex flex-wrap gap-1">
                      <Badge tone={m.status === "APPROVED" ? "green" : m.status === "QC_FAILED" ? "burgundy" : "amber"}>{MOCKUP_STATUS_LABELS[m.status]}</Badge>
                      <Badge>{m.role}</Badge>
                      {m.approximateScale && <Badge tone="amber">Yaklaşık ölçek</Badge>}
                      {m.aiRoom && <Badge>AI oda</Badge>}
                    </div>
                  </li>
                ))}
            </ul>
          )}
        </Card>
      )}

      {!figure && tab === "listing" && (
        <Card>
          <CardHeader
            title="Etsy ilanı"
            description="Başlık, tag, açıklama, galeri planı ve export paketi Listing Studio'dadır. Etsy'ye yükleme sizin onayınızla ve elle yapılır."
            action={
              <Link href={`/listings/${id}`} className="text-sm text-teal hover:underline" data-testid="open-listing-studio">
                Listing Studio&apos;da aç →
              </Link>
            }
          />
          {listingVersions.length === 0 ? (
            <EmptyState title="Henüz ilan sürümü yok" />
          ) : (
            <ul className="divide-y divide-line text-sm">
              {listingVersions.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center gap-2 px-5 py-3">
                  <Link className="text-teal hover:underline" href={`/listings/${id}?v=${v.id}`}>
                    v{v.version}
                  </Link>
                  <Badge tone={v.status === "APPROVED" ? "green" : v.status === "VALIDATED" ? "teal" : "amber"}>{LISTING_VERSION_STATUS_LABELS[v.status]}</Badge>
                  <span className="text-xs text-muted">Design v{v.designVersion}</span>
                  <span className="min-w-0 flex-1 truncate">{v.title}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {tab === "design" && (
        <div className="space-y-6">
          <Card>
            <CardHeader title="Artwork dosyaları" description="ORIGINAL dosyalar kilitlidir: üzerine yazılamaz, silinemez. Her dosyanın SHA-256 hash'i saklanır." />
            <div className="border-b border-line p-5">
              <ArtworkUploadForm action={uploadArtworkAction.bind(null, id)} />
            </div>
            {artwork.length === 0 ? (
              <EmptyState title="Henüz artwork yok" />
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
                  <tr>
                    <th className="px-4 py-2">Önizleme</th>
                    <th className="px-4 py-2">Dosya</th>
                    <th className="px-4 py-2">Aşama</th>
                    <th className="px-4 py-2">Boyut</th>
                    <th className="px-4 py-2">Çalışma hedefinde etkin DPI</th>
                    <th className="px-4 py-2">SHA-256</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {artwork.map((a) => {
                    const target = product.repeatWidthIn && product.repeatHeightIn
                      ? { w: product.repeatWidthIn, h: product.repeatHeightIn, src: "ürün tekrar ölçüsü" }
                      : product.productType === "WALLPAPER_MURAL"
                        ? null
                        : { w: brand.workingTargets.masterRepeatWidthIn, h: brand.workingTargets.masterRepeatHeightIn, src: "marka çalışma hedefi" };
                    const res = target && a.widthPx && a.heightPx ? checkResolution(a.widthPx, a.heightPx, target.w, target.h, 150) : null;
                    return (
                      <tr key={a.id}>
                        <td className="px-4 py-2">
                          {/* eslint-disable-next-line @next/next/no-img-element -- yetkili API rotasından gelen orijinal dosya */}
                          <img src={`/api/artwork/${a.id}`} alt={`${product.sku} artwork`} className="h-16 w-16 rounded border border-line object-cover" />
                        </td>
                        <td className="px-4 py-2">
                          {a.fileName}
                          <span className="block text-xs text-muted">{(a.bytes / 1024 / 1024).toFixed(2)} MB · v{a.designVersion}</span>
                        </td>
                        <td className="px-4 py-2">
                          <Badge tone={a.stage === "ORIGINAL" ? "gold" : "neutral"}>{a.stage}</Badge>
                        </td>
                        <td className="px-4 py-2">
                          {a.widthPx} × {a.heightPx} px
                        </td>
                        <td className="px-4 py-2 text-xs">
                          {res ? (
                            <>
                              <span className={res.meetsMinimum && res.aspectOk ? "text-[#2e5b2b]" : "text-burgundy"}>{res.effectiveDpi} DPI</span>
                              <span className="block text-muted">
                                {target!.w}×{target!.h} in ({target!.src}); 150 DPI için {res.requiredAtMinimum.widthPx}×{res.requiredAtMinimum.heightPx} px
                              </span>
                              {res.notes.map((n) => (
                                <span key={n} className="block text-burgundy">
                                  {n}
                                </span>
                              ))}
                            </>
                          ) : (
                            <span className="text-muted">Mural: Tasarım stüdyosu QC (brief ölçüsü)</span>
                          )}
                        </td>
                        <td className="px-4 py-2 font-mono text-xs" title={a.sha256}>
                          {a.sha256.slice(0, 16)}…
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </Card>
          <Notice tone="teal" title="Brief, prompt ve baskı kalite kontrolü Tasarım stüdyosu'da">
            Seam analizi, 2×2/3×3 tekrar önizlemesi, DPI, oran ve renk profili kontrolleri için{" "}
            <Link className="underline" href={`/design-studio/${id}`}>
              Tasarım stüdyosu
            </Link>
            &apos;yu kullanın. Buradaki 150 DPI sütunu matematiksel bir örnektir; gerçek gereksinim Printseekers tarafından doğrulanmalıdır.
          </Notice>
        </div>
      )}

      {fig && tab === "figure" && <FigureIdentityTab productId={id} data={fig} shopName={shop.name} />}
      {fig && tab === "variants" && <FigureVariantsTab productId={id} data={fig} />}
      {fig && tab === "pricing" && <FigurePricingTab data={fig} />}
      {fig && tab === "listing" && <FigureListingTab productId={id} data={fig} shopName={shop.name} providers={(await getTextProviderStatuses()).filter((p) => p.configured)} />}

      {tab === "channels" && <ProductChannelsTab product={product} />}
      {general && tab === "details" && <GeneralDetailsTab productId={id} />}
      {general && tab === "variants" && <GeneralVariantsTab productId={id} />}

      {!figure && !general && tab === "variants" && (
        <Card>
          <CardHeader title="Varyasyonlar (Ölçü × Malzeme)" description="Renk varyasyonu kullanılmaz; farklı paletler ayrı ürün olarak yönetilir. Eksik maliyet tahmin edilmez." />
          <div className="border-b border-line p-5">
            <VariantForm action={saveVariantAction.bind(null, id)} materials={materials} sizes={sizes} />
          </div>
          {variants.length === 0 ? (
            <EmptyState title="Henüz varyasyon yok" />
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
                <tr>
                  <th className="px-4 py-2">Malzeme</th>
                  <th className="px-4 py-2">Ölçü</th>
                  <th className="px-4 py-2">Üretim</th>
                  <th className="px-4 py-2">Kargo</th>
                  <th className="px-4 py-2">Fiyat</th>
                  <th className="px-4 py-2">Maliyet kaynağı</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {variants.map((v) => {
                  const m = matName.get(v.materialId);
                  const s = sizeName.get(v.sizeId);
                  return (
                    <tr key={v.id}>
                      <td className="px-4 py-2">
                        {m?.name ?? "?"} {m && <VerificationBadge status={m.verification} />}
                      </td>
                      <td className="px-4 py-2">
                        {s ? `${SIZE_KIND_LABELS[s.kind]} · ${s.label}` : "?"} {s && <VerificationBadge status={s.verification} />}
                      </td>
                      <td className="px-4 py-2">{usd(v.productionCost)}</td>
                      <td className="px-4 py-2">{usd(v.shippingCost)}</td>
                      <td className="px-4 py-2">{usd(v.price)}</td>
                      <td className="px-4 py-2 text-xs text-muted">{v.costSource ?? "—"}</td>
                      <td className="px-4 py-2 text-right">
                        <form action={deleteVariantAction.bind(null, id, v.id)}>
                          <Button variant="ghost" className="text-xs text-burgundy">
                            Sil
                          </Button>
                        </form>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {!figure && tab === "pricing" && (
        <PricingTab
          rows={priceVariants(
            variants.map((v) => ({
              variantId: v.id,
              label: `${matName.get(v.materialId)?.name ?? "?"} · ${sizeName.get(v.sizeId)?.label ?? "?"}`,
              price: v.price,
              productionCost: v.productionCost,
              shippingCost: v.shippingCost,
            })),
            fees,
            { minMarginPct: brand.minMarginPct, targetMarginPct: brand.targetMarginPct },
          )}
          feeVerified={fees.verification === "VERIFIED"}
          minMargin={brand.minMarginPct}
          targetMargin={brand.targetMarginPct}
        />
      )}

      {tab === "activity" && (
        <Card>
          <CardHeader title="Aktivite" description="Değiştirilemez denetim kaydı." />
          {activity.length === 0 ? (
            <EmptyState title="Kayıt yok" />
          ) : (
            <ul className="divide-y divide-line text-sm">
              {activity.map((a) => (
                <li key={a.id} className="flex justify-between gap-4 px-5 py-2.5">
                  <span>
                    <span className="font-mono text-xs">{a.action}</span> <span className="text-muted">· {a.actor}</span>
                    <span className="block text-xs text-muted">{JSON.stringify(a.details)}</span>
                  </span>
                  <time className="shrink-0 text-xs text-muted">{new Date(a.createdAt).toLocaleString("tr-TR")}</time>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}

function PricingTab({
  rows,
  feeVerified,
  minMargin,
  targetMargin,
}: {
  rows: ReturnType<typeof priceVariants>;
  feeVerified: boolean;
  minMargin: number;
  targetMargin: number;
}) {
  const statusLabel = {
    OK: ["green", "Uygun"],
    MISSING_COST: ["amber", "Maliyet eksik"],
    NEGATIVE: ["burgundy", "Negatif kâr"],
    BELOW_MIN_MARGIN: ["burgundy", "Min. marj altı"],
    NO_PRICE: ["amber", "Fiyat yok"],
  } as const;
  return (
    <div className="space-y-4">
      {!feeVerified && (
        <Notice title="Ücret tablosu doğrulanmadı">
          Hesaplar varsayılan Etsy oranlarıyla yapılıyor. <Link href="/settings/production" className="underline">Ayarlar → Üretim & ücretler</Link> üzerinden doğrulayın.
        </Notice>
      )}
      <Card>
        <CardHeader title="Varyasyon bazında kârlılık" description={`Minimum marj %${minMargin} · Hedef marj %${targetMargin}. Rakip verisi olmadığı için rekabetçi fiyat hesaplanmaz.`} />
        {rows.length === 0 ? (
          <EmptyState title="Önce varyasyon ekleyin" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
                <tr>
                  <th className="px-4 py-2">Varyasyon</th>
                  <th className="px-4 py-2">Durum</th>
                  <th className="px-4 py-2">Mevcut fiyat</th>
                  <th className="px-4 py-2">Katkı kârı</th>
                  <th className="px-4 py-2">Marj</th>
                  <th className="px-4 py-2">Başabaş</th>
                  <th className="px-4 py-2">Min. kabul</th>
                  <th className="px-4 py-2">Önerilen normal</th>
                  <th className="px-4 py-2">Promosyon (maks. indirim)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => {
                  const rec = r.recommendation;
                  const b = rec?.breakdownAtCurrentPrice;
                  const [tone, label] = statusLabel[r.status];
                  return (
                    <tr key={r.variantId}>
                      <td className="px-4 py-2">{r.label}</td>
                      <td className="px-4 py-2">
                        <Badge tone={tone}>{label}</Badge>
                      </td>
                      <td className="px-4 py-2">{usd(rec?.customerFacingPrice)}</td>
                      <td className={cn("px-4 py-2", b && b.contributionProfit < 0 && "text-burgundy")}>{usd(b?.contributionProfit)}</td>
                      <td className="px-4 py-2">{b?.contributionMarginPct === null || b === undefined || b === null ? "—" : `%${b.contributionMarginPct}`}</td>
                      <td className="px-4 py-2">{usd(rec?.breakEvenPrice)}</td>
                      <td className="px-4 py-2">{usd(rec?.minimumAcceptablePrice)}</td>
                      <td className="px-4 py-2 font-medium">{usd(rec?.recommendedRegularPrice)}</td>
                      <td className="px-4 py-2">
                        {rec?.recommendedPromotionalPrice ? `${usd(rec.recommendedPromotionalPrice)} (%${rec.maxSafeDiscountPct})` : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
