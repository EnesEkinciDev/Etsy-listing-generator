import Link from "next/link";
import { notFound } from "next/navigation";
import { addListingAction, addSnapshotAction, deleteCompetitorAction, deleteListingAction, updateCompetitorAction } from "@/app/actions/research";
import { OriginBadge } from "@/components/badges";
import { CompetitorFields } from "@/components/research/competitor-fields";
import { IntelligenceNav } from "@/components/research/sub-nav";
import { DataSourceSelect, fmtDate, fmtNum, usd } from "@/components/research/shared";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { listingMomentum, SEGMENT_LABELS } from "@/lib/domain/research";

export const metadata = { title: "Rakip" };

export default async function CompetitorPage({ params }: PageProps<"/intelligence/competitors/[id]">) {
  const { id } = await params;
  const repo = await getRepository();
  const competitor = await repo.get("competitors", id);
  if (!competitor) notFound();
  const [sources, listings] = await Promise.all([repo.list("dataSources"), repo.list("competitorListings", { where: { competitorId: id } })]);
  const snaps = await Promise.all(listings.map((l) => repo.list("competitorSnapshots", { where: { competitorListingId: l.id } })));
  const now = new Date().toISOString().slice(0, 16);

  return (
    <div className="max-w-7xl">
      <PageHeader
        title={competitor.shopName}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {competitor.segment ? SEGMENT_LABELS[competitor.segment] : "Segment belirlenmedi"}
            {competitor.isBenchmark && <Badge tone="gold">Benchmark</Badge>}
            <OriginBadge origin={competitor.origin} />
            {competitor.shopUrl && (
              <a className="text-teal underline" href={competitor.shopUrl} target="_blank" rel="noreferrer">
                Mağaza
              </a>
            )}
          </span>
        }
        action={
          <Link href="/intelligence/competitors" className="text-sm text-teal hover:underline">
            ← Rakipler
          </Link>
        }
      />
      <IntelligenceNav active="/intelligence/competitors" />
      <div className="mb-6">
        <Notice tone="teal" title="Kopyalama yok">
          Rakip görselleri, desenleri, açıklamaları ve marka kimliği kendi ürünümüz gibi kullanılmaz. Bu sayfa yalnızca talep ve boşluk analizi içindir.
        </Notice>
      </div>

      <div className="space-y-6">
        {listings.length === 0 && (
          <Card>
            <EmptyState title="İzlenen ilan yok">Aşağıdan ilan ekleyin veya bestseller CSV&apos;si içe aktarın.</EmptyState>
          </Card>
        )}
        {listings.map((l, i) => {
          const s = snaps[i];
          const m = listingMomentum(s, 30);
          const last = m.latest;
          return (
            <Card key={l.id} data-listing={l.etsyListingId ?? l.id}>
              <CardHeader
                title={l.title ?? `Listing ${l.etsyListingId ?? ""}`}
                description={
                  <span className="flex flex-wrap gap-x-3 gap-y-1">
                    {l.etsyListingId && <span className="font-mono">#{l.etsyListingId}</span>}
                    {l.listingUrl && (
                      <a className="text-teal underline" href={l.listingUrl} target="_blank" rel="noreferrer">
                        İlan
                      </a>
                    )}
                    {l.category && <span>{l.category}</span>}
                    <span>Oluşturma: {fmtDate(l.listingCreatedAt)}</span>
                    <OriginBadge origin={l.origin} />
                  </span>
                }
                action={
                  <form action={deleteListingAction.bind(null, id, l.id)}>
                    <Button variant="ghost" className="text-xs text-burgundy">
                      İlanı sil
                    </Button>
                  </form>
                }
              />
              <div className="grid gap-4 p-5 text-sm lg:grid-cols-3">
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
                  <dt className="text-muted">Stil / motif</dt>
                  <dd>{[l.designStyle, l.mainMotif].filter(Boolean).join(" · ") || "—"}</dd>
                  <dt className="text-muted">Hedef oda</dt>
                  <dd>{l.targetRoom ?? "—"}</dd>
                  <dt className="text-muted">Mockup stili</dt>
                  <dd>{l.mockupStyle ?? "—"}</dd>
                  <dt className="text-muted">Renkler</dt>
                  <dd>{l.dominantColors.join(", ") || "—"}</dd>
                  <dt className="text-muted">Malzeme / ölçü</dt>
                  <dd>{[...l.materialOptions, ...l.sizeOptions].join(", ") || "—"}</dd>
                  <dt className="text-muted">SEO kümeleri</dt>
                  <dd>{l.seoKeywordClusters.join(", ") || "—"}</dd>
                </dl>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
                  <dt className="text-muted">Son gözlem</dt>
                  <dd>{last ? fmtDate(last.observedAt) : "—"}</dd>
                  <dt className="text-muted">Bestseller</dt>
                  <dd>{last?.bestsellerBadge === null || !last ? "—" : last.bestsellerBadge ? "Var (tek başına satış kanıtı değil)" : "Yok"}</dd>
                  <dt className="text-muted">Yorum / favori</dt>
                  <dd>
                    {fmtNum(last?.reviewCount ?? null, 0)} / {fmtNum(last?.favoriteCount ?? null, 0)}
                  </dd>
                  <dt className="text-muted">Puan</dt>
                  <dd>{fmtNum(last?.rating ?? null)}</dd>
                  <dt className="text-muted">Tam boy / numune</dt>
                  <dd>
                    {usd(last?.fullSizePrice)} / {usd(last?.samplePrice)}
                  </dd>
                  <dt className="text-muted">Normal / indirimli / kargo</dt>
                  <dd>
                    {usd(last?.regularPrice)} / {usd(last?.discountedPrice)} / {usd(last?.shippingPrice)}
                  </dd>
                  <dt className="text-muted">Tahmini satış</dt>
                  <dd>
                    {last?.estimatedSales !== null && last?.estimatedSales !== undefined ? (
                      <>
                        {fmtNum(last.estimatedSales, 0)} <Badge tone="amber">Tahmin · {last.estimatesProvider}</Badge>
                      </>
                    ) : (
                      "Veri yok"
                    )}
                  </dd>
                </dl>
                <div className="rounded-md border border-line bg-ivory p-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted">Momentum (son 30 gün)</p>
                  {m.reviewsPerDay === null && m.favoritesPerDay === null ? (
                    <p className="mt-1 text-sm text-muted">Hesaplanamadı. {m.notes.join(" ")}</p>
                  ) : (
                    <p className="mt-1 text-sm">
                      Yorum: <strong>{m.reviewsPerDay ?? "—"}</strong>/gün ({m.reviewDelta !== null ? `+${m.reviewDelta}` : "—"}) · Favori:{" "}
                      <strong>{m.favoritesPerDay ?? "—"}</strong>/gün · {m.observations} gözlem, {m.windowDays} gün
                    </p>
                  )}
                  <p className="mt-1 text-xs text-muted">
                    Momentum yalnızca gözlemler arası değişimden hesaplanır; eski ilanların birikmiş yorum sayısı yeni ilanların hızıyla karşılaştırılmaz.
                  </p>
                  {m.notes
                    .filter((n) => !n.startsWith("Momentum için"))
                    .map((n) => (
                      <p key={n} className="text-xs text-[#7a5300]">
                        {n}
                      </p>
                    ))}
                </div>
              </div>
              <details className="border-t border-line px-5 py-3">
                <summary className="cursor-pointer text-sm text-teal">Yeni gözlem ekle ({s.length} kayıtlı)</summary>
                <div className="mt-3">
                  <ActionForm action={addSnapshotAction.bind(null, id, l.id)} submitLabel="Gözlemi kaydet" className="grid gap-3 md:grid-cols-6">
                    <Field label="Gözlem zamanı" htmlFor={`o-${l.id}`}>
                      <Input id={`o-${l.id}`} name="observedAt" type="datetime-local" defaultValue={now} required />
                    </Field>
                    <Field label="Bestseller" htmlFor={`b-${l.id}`}>
                      <Select id={`b-${l.id}`} name="bestsellerBadge" defaultValue="">
                        <option value="">Bilinmiyor</option>
                        <option value="true">Var</option>
                        <option value="false">Yok</option>
                      </Select>
                    </Field>
                    {(
                      [
                        ["reviewCount", "Yorum"],
                        ["favoriteCount", "Favori"],
                        ["rating", "Puan"],
                        ["fullSizePrice", "Tam boy $"],
                        ["samplePrice", "Numune $"],
                        ["regularPrice", "Normal $"],
                        ["discountedPrice", "İndirimli $"],
                        ["shippingPrice", "Kargo $"],
                        ["estimatedSales", "Tahmini satış"],
                        ["estimatedRevenue", "Tahmini gelir $"],
                      ] as const
                    ).map(([name, label]) => (
                      <Field key={name} label={label} htmlFor={`${name}-${l.id}`}>
                        <Input id={`${name}-${l.id}`} name={name} inputMode="decimal" />
                      </Field>
                    ))}
                    <Field label="Tahmin sağlayıcısı" htmlFor={`ep-${l.id}`}>
                      <Input id={`ep-${l.id}`} name="estimatesProvider" placeholder="EverBee" />
                    </Field>
                    <DataSourceSelect sources={sources} id={`ds-${l.id}`} />
                  </ActionForm>
                </div>
              </details>
            </Card>
          );
        })}

        <Card>
          <CardHeader title="İlan ekle" description="Listing ID, URL veya başlıktan en az biri. Görsel ve açıklamalar kopyalanmaz; yalnızca nitelikler not edilir." />
          <div className="p-5">
            <ActionForm action={addListingAction.bind(null, id)} submitLabel="İlanı ekle" className="grid gap-3 md:grid-cols-4">
              {(
                [
                  ["etsyListingId", "Etsy listing ID", "1234567890"],
                  ["listingUrl", "İlan URL", "https://www.etsy.com/listing/…"],
                  ["title", "Başlık", ""],
                  ["category", "Kategori", "Peel and Stick Wallpaper"],
                  ["designStyle", "Tasarım stili", "Dark floral"],
                  ["mainMotif", "Ana motif", "Peony"],
                  ["targetRoom", "Hedef oda", "Bedroom"],
                  ["mockupStyle", "Mockup stili", "Moody bedroom, wide shot"],
                  ["dominantColors", "Baskın renkler (virgülle)", "black, blush, sage"],
                  ["materialOptions", "Malzeme seçenekleri", "peel and stick, traditional"],
                  ["sizeOptions", "Ölçü seçenekleri", "24x48 sample, 24x108"],
                  ["seoKeywordClusters", "SEO kümeleri", "dark floral, moody wallpaper"],
                ] as const
              ).map(([name, label, ph]) => (
                <Field key={name} label={label} htmlFor={`nl-${name}`}>
                  <Input id={`nl-${name}`} name={name} placeholder={ph} type={name === "listingUrl" ? "url" : "text"} />
                </Field>
              ))}
              <Field label="İlan oluşturma tarihi" htmlFor="nl-created">
                <Input id="nl-created" name="listingCreatedAt" type="date" />
              </Field>
            </ActionForm>
          </div>
        </Card>

        <Card>
          <CardHeader title="Mağaza bilgileri" />
          <div className="p-5">
            <ActionForm action={updateCompetitorAction.bind(null, id)} resetOnSuccess={false}>
              <CompetitorFields c={competitor} />
            </ActionForm>
          </div>
          <div className="border-t border-line px-5 py-3">
            <form action={deleteCompetitorAction.bind(null, id)}>
              <Button variant="ghost" className="text-xs text-burgundy">
                Rakibi sil (ilanlar bağımsız kalır)
              </Button>
            </form>
          </div>
        </Card>
      </div>
    </div>
  );
}
