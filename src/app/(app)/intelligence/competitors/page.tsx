import Link from "next/link";
import { addCompetitorAction, importCompetitorCsvAction } from "@/app/actions/research";
import { OriginBadge } from "@/components/badges";
import { CompetitorFields } from "@/components/research/competitor-fields";
import { IntelligenceNav } from "@/components/research/sub-nav";
import { CsvFields, usd } from "@/components/research/shared";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Card, CardHeader, EmptyState, Notice, PageHeader } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { COMPETITOR_SEGMENTS, priceStats, SEGMENT_LABELS, type CompetitorSnapshot } from "@/lib/domain/research";

export const metadata = { title: "Rakipler" };

export default async function CompetitorsPage() {
  const repo = await getRepository();
  const [sources, competitors, listings, snapshots] = await Promise.all([
    repo.list("dataSources"),
    repo.list("competitors"),
    repo.list("competitorListings"),
    repo.list("competitorSnapshots", { limit: 5000 }),
  ]);
  const latestByListing = new Map<string, CompetitorSnapshot>();
  for (const s of snapshots) if (!latestByListing.has(s.competitorListingId)) latestByListing.set(s.competitorListingId, s); // azalan sıralı
  const coveredSegments = new Set(competitors.map((c) => c.segment).filter(Boolean));
  const missingSegments = COMPETITOR_SEGMENTS.filter((s) => !coveredSegments.has(s));
  const sorted = [...competitors].sort((a, b) => Number(b.isBenchmark) - Number(a.isBenchmark) || a.shopName.localeCompare(b.shopName));

  return (
    <div className="max-w-7xl">
      <PageHeader
        title="İstihbarat"
        description="Competitor Intelligence ve Bestseller Research. Amaç kopyalamak değil; talep, estetik yönelim ve karşılanmamış ihtiyaçları anlamak."
      />
      <IntelligenceNav active="/intelligence/competitors" />

      {competitors.length > 0 && missingSegments.length > 0 && (
        <div className="mb-6">
          <Notice tone="teal" title="Segment kapsamı eksik">
            Henüz incelenmeyen segmentler: {missingSegments.map((s) => SEGMENT_LABELS[s]).join(", ")}. Tek bir mağaza tek doğruluk kaynağı değildir.
          </Notice>
        </div>
      )}

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Rakip mağaza ekle" />
          <div className="p-5">
            <ActionForm action={addCompetitorAction} submitLabel="Rakibi ekle">
              <CompetitorFields />
            </ActionForm>
          </div>
        </Card>
        <Card>
          <CardHeader
            title="Bestseller araştırma CSV"
            description="Her satır: mağaza + ilan + o tarihteki gözlem. Aynı ilanı farklı tarihlerde içe aktarmak momentum (zaman serisi) oluşturur."
          />
          <div className="p-5">
            <ActionForm action={importCompetitorCsvAction} submitLabel="İçe aktar" className="grid gap-4">
              <CsvFields template="competitor-listings" sources={sources} />
            </ActionForm>
            <p className="mt-3 text-xs text-muted">
              estimated_sales / estimated_revenue yalnızca sağlayıcı tahminidir (estimates_provider zorunlu). sample_price ile full_size_price ayrı tutulur.
            </p>
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader title={`Rakipler (${competitors.length})`} />
        {competitors.length === 0 ? (
          <EmptyState title="Rakip yok">Başlangıç benchmark&apos;ı RoomBloomArt eklenebilir; ancak segmentlere yayılan bir liste oluşturun.</EmptyState>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
              <tr>
                <th className="px-4 py-2">Mağaza</th>
                <th className="px-4 py-2">Segment</th>
                <th className="px-4 py-2">İzlenen ilan</th>
                <th className="px-4 py-2">Tam boy fiyat (medyan)</th>
                <th className="px-4 py-2">Numune fiyatı (medyan)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {sorted.map((c) => {
                const ls = listings.filter((l) => l.competitorId === c.id);
                const latest = ls.map((l) => latestByListing.get(l.id)).filter((s): s is CompetitorSnapshot => Boolean(s));
                const full = priceStats(latest.map((s) => s.fullSizePrice));
                const sample = priceStats(latest.map((s) => s.samplePrice));
                return (
                  <tr key={c.id} data-competitor={c.shopName}>
                    <td className="px-4 py-2">
                      <Link className="font-medium text-teal hover:underline" href={`/intelligence/competitors/${c.id}`}>
                        {c.shopName}
                      </Link>{" "}
                      {c.isBenchmark && <Badge tone="gold">Benchmark</Badge>} <OriginBadge origin={c.origin} />
                    </td>
                    <td className="px-4 py-2">{c.segment ? SEGMENT_LABELS[c.segment] : <span className="text-muted">—</span>}</td>
                    <td className="px-4 py-2">{ls.length}</td>
                    <td className="px-4 py-2">{full ? `${usd(full.median)} (n=${full.n})` : "Veri yok"}</td>
                    <td className="px-4 py-2">{sample ? `${usd(sample.median)} (n=${sample.n})` : "Veri yok"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
