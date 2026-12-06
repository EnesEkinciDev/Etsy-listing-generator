import Link from "next/link";
import { OriginBadge } from "@/components/badges";
import { ScoreBadge } from "@/components/opportunities/score-badge";
import { Badge, Card, EmptyState, LinkButton, Notice, PageHeader } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { OPPORTUNITY_STATUS_LABELS, type OpportunityScoreRecord } from "@/lib/domain/research";
import { computeOpportunity, resolveScoring } from "@/lib/domain/scoring";
import { PRODUCT_TYPE_LABELS } from "@/lib/domain/types";

export const metadata = { title: "Ürün fikirleri" };

export default async function OpportunitiesPage({ searchParams }: PageProps<"/opportunities">) {
  const sp = await searchParams;
  const showAll = sp.all === "1";
  const repo = await getRepository();
  const [opps, scores, brand] = await Promise.all([repo.list("opportunities"), repo.list("opportunityScores", { limit: 5000 }), repo.getBrandSettings()]);
  const { thresholds, customWeights } = resolveScoring(brand);
  const latest = new Map<string, OpportunityScoreRecord>();
  for (const s of scores) if (!latest.has(s.opportunityId)) latest.set(s.opportunityId, s);
  const visible = opps.filter((o) => showAll || o.status === "OPEN" || o.status === "CONVERTED");
  const rows = visible
    .map((o) => {
      const s = latest.get(o.id) ?? null;
      const eligible = s ? computeOpportunity(s.factorInputs, s.weights, thresholds).eligibleForAutoQueue : false;
      return { o, s, eligible };
    })
    .sort((a, b) => (b.s?.opportunityScore ?? -1) - (a.s?.opportunityScore ?? -1));

  return (
    <div className="max-w-7xl">
      <PageHeader
        title="Ürün fikirleri"
        description="Pazar araştırmasından çıkan ürün fikirlerini kanıtlara bağlayıp puanlayın; güçlü olanı ürüne dönüştürün. Puan bir satış garantisi değildir; ayrıca ne kadar veriye dayandığı (güven) gösterilir."
        action={
          <div className="flex gap-2">
            <LinkButton variant="secondary" href="/settings/scoring">
              Skor ağırlıkları{customWeights ? " (özel)" : ""}
            </LinkButton>
            <LinkButton href="/opportunities/new">Yeni fırsat</LinkButton>
          </div>
        }
      />
      <div className="mb-4">
        <Notice tone="teal" title="Otomatik üretim kuyruğu kuralı">
          Bir fırsat yalnızca veri güveni ≥ {thresholds.minConfidenceForAutoQueue}, veri kapsamı ≥ %{thresholds.minCoverageForAutoQueue} ve sınıfı High Potential veya
          üstü olduğunda kuyruğa uygun sayılır. Düşük güvenli yüksek skorlar kuyruğa alınmaz.
        </Notice>
      </div>
      <Card>
        {rows.length === 0 ? (
          <EmptyState title="Henüz fırsat yok" action={<LinkButton href="/opportunities/new">İlk fırsatı oluştur</LinkButton>}>
            Önce Pazar araştırması bölümünde kanıt toplayın, sonra fırsatı bu kanıtlara bağlayarak skorlayın.
          </EmptyState>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
              <tr>
                <th className="px-4 py-2">Konsept</th>
                <th className="px-4 py-2">Tip</th>
                <th className="px-4 py-2">Skor</th>
                <th className="px-4 py-2">Veri güveni</th>
                <th className="px-4 py-2">Kapsam</th>
                <th className="px-4 py-2">Kanıt</th>
                <th className="px-4 py-2">Durum</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map(({ o, s, eligible }) => (
                <tr key={o.id} data-opportunity={o.concept}>
                  <td className="px-4 py-2">
                    <Link className="font-medium text-teal hover:underline" href={`/opportunities/${o.id}`}>
                      {o.concept}
                    </Link>
                    {o.primaryKeyword && <span className="block text-xs text-muted">{o.primaryKeyword}</span>}
                  </td>
                  <td className="px-4 py-2 text-xs">{o.productType ? PRODUCT_TYPE_LABELS[o.productType] : "—"}</td>
                  <td className="px-4 py-2">
                    <ScoreBadge score={s?.opportunityScore ?? null} classification={s?.classification ?? null} provisional={s?.provisional ?? false} />
                  </td>
                  <td className="px-4 py-2">{s ? s.dataConfidence : "—"}</td>
                  <td className="px-4 py-2">{s ? `%${s.coveragePct}` : "—"}</td>
                  <td className="px-4 py-2">{o.marketEvidence.length}</td>
                  <td className="px-4 py-2">
                    <Badge tone={o.status === "CONVERTED" ? "green" : "neutral"}>{OPPORTUNITY_STATUS_LABELS[o.status]}</Badge>{" "}
                    {eligible && o.status === "OPEN" && <Badge tone="gold">Kuyruğa uygun</Badge>} <OriginBadge origin={o.origin} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <p className="mt-3 text-xs text-muted">
        {showAll ? (
          <Link className="text-teal underline" href="/opportunities">
            Yalnızca açık ve dönüştürülmüş fırsatları göster
          </Link>
        ) : (
          <Link className="text-teal underline" href="/opportunities?all=1">
            Reddedilen ve arşivlenen fırsatları da göster
          </Link>
        )}
      </p>
    </div>
  );
}
