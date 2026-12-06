import Link from "next/link";
import { notFound } from "next/navigation";
import {
  convertOpportunityAction,
  deleteOpportunityAction,
  scoreOpportunityAction,
  updateOpportunityAction,
} from "@/app/actions/opportunities";
import { OriginBadge } from "@/components/badges";
import { OpportunityFields } from "@/components/opportunities/opportunity-fields";
import { ScoreBadge } from "@/components/opportunities/score-badge";
import { EstimateBadge, fmtDate, fmtNum, IntegrationStatus } from "@/components/research/shared";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, LinkButton, Notice, PageHeader } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { getActiveShop } from "@/lib/data/shops";
import { productTypesFor } from "@/lib/domain/shops";
import { OPPORTUNITY_STATUS_LABELS } from "@/lib/domain/research";
import { computeOpportunity, FACTOR_LABELS, OPPORTUNITY_FACTORS, resolveScoring, type OpportunityFactor } from "@/lib/domain/scoring";
import { PRODUCT_TYPE_LABELS } from "@/lib/domain/types";
import { loadEvidenceOptions } from "@/lib/services/evidence-options";

export const metadata = { title: "Fırsat" };

const FACTOR_HINTS: Record<OpportunityFactor, string> = {
  etsyDemand: "Etsy arama/satın alma talebi: keyword metrikleri, bestseller gözlemleri.",
  competitionOpportunity: "Yüksek = rekabet boşluğu var (az sayıda güçlü ilan, zayıf görseller).",
  salesMomentum: "Rakip ilanlarda yorum/favori artış hızı (gözlem farkları).",
  keywordPurchaseIntent: "Keyword'lerin satın alma niyeti (PURCHASE) oranı.",
  pinterestTrendAlignment: "Pinterest trend kayıtları; tek başına Etsy talebi değildir.",
  profitability: "Fiyatlandırma motorundaki marj; maliyet yoksa boş bırakın.",
  visualConversionPotential: "Mockup ve kapak görselinde öne çıkma potansiyeli (değerlendirme).",
  productDifferentiation: "Rakiplerden ayrışma derecesi (kopya değil).",
  productionFeasibility: "Printseekers ile üretilebilirlik, seamless/mural uygunluğu.",
};

export default async function OpportunityPage({ params }: PageProps<"/opportunities/[id]">) {
  const { id } = await params;
  const repo = await getRepository();
  const opp = await repo.get("opportunities", id);
  if (!opp) notFound();
  const [options, scores, brand, product] = await Promise.all([
    loadEvidenceOptions(repo),
    repo.list("opportunityScores", { where: { opportunityId: id }, limit: 50 }),
    repo.getBrandSettings(),
    opp.productId ? repo.getProduct(opp.productId) : Promise.resolve(null),
  ]);
  const { weights, thresholds } = resolveScoring(brand);
  const latest = scores[0] ?? null;
  const result = latest ? computeOpportunity(latest.factorInputs, latest.weights, thresholds) : null;
  const shop = new Map(options.competitors.map((c) => [c.id, c.shopName]));

  const linked = opp.marketEvidence.map((ref) => {
    if (ref.type === "market_research") {
      const e = options.evidence.find((x) => x.id === ref.id);
      return { ref, label: e ? `${e.keyword ?? e.category ?? "—"} · ${e.metricName}: ${e.metricValue ?? e.metricText}` : null, est: e?.isEstimate, date: e?.collectedAt, kind: "Pazar kanıtı" };
    }
    if (ref.type === "keyword") {
      const k = options.keywords.find((x) => x.id === ref.id);
      return { ref, label: k?.phrase ?? null, est: undefined, date: k?.createdAt, kind: "Keyword" };
    }
    if (ref.type === "pinterest_trend") {
      const t = options.trends.find((x) => x.id === ref.id);
      return { ref, label: t ? `${t.term}${t.growthPct !== null ? ` (+%${t.growthPct})` : ""}` : null, est: t?.isEstimate, date: t?.observedAt, kind: "Pinterest" };
    }
    const l = options.listings.find((x) => x.id === ref.id);
    return { ref, label: l ? `${(l.competitorId && shop.get(l.competitorId)) || "?"} · ${l.title ?? l.etsyListingId}` : null, est: undefined, date: l?.createdAt, kind: "Rakip ilanı" };
  });

  return (
    <div className="max-w-7xl">
      <PageHeader
        title={opp.concept}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {opp.productType ? PRODUCT_TYPE_LABELS[opp.productType] : "Ürün tipi seçilmedi"}
            <Badge>{OPPORTUNITY_STATUS_LABELS[opp.status]}</Badge>
            <OriginBadge origin={opp.origin} />
          </span>
        }
        action={
          <Link href="/opportunities" className="text-sm text-teal hover:underline">
            ← Ürün fikirleri
          </Link>
        }
      />

      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <p className="text-xs font-medium uppercase tracking-wide text-muted">Son skor</p>
          {latest && result ? (
            <div className="mt-2 space-y-2 text-sm">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-3xl font-semibold tabular-nums" data-testid="opportunity-score">
                  {latest.opportunityScore ?? "—"}
                </span>
                <ScoreBadge score={latest.opportunityScore} classification={latest.classification} provisional={latest.provisional} />
                <span>
                  Veri güveni <strong data-testid="data-confidence">{latest.dataConfidence}</strong>
                </span>
                <span>
                  Kapsam <strong>%{latest.coveragePct}</strong>
                </span>
                {result.eligibleForAutoQueue ? <Badge tone="gold">Üretim kuyruğuna uygun</Badge> : <Badge tone="burgundy">Otomatik kuyruğa alınmaz</Badge>}
              </div>
              {latest.missingFactors.length > 0 && (
                <p className="text-[#7a5300]">
                  Eksik faktörler (sıfır sayılmadı, skor bilinenlerle yeniden normalize edildi):{" "}
                  {latest.missingFactors.map((f) => FACTOR_LABELS[f as OpportunityFactor] ?? f).join(", ")}
                </p>
              )}
              {result.blockers.length > 0 && <p className="text-xs text-muted">Kuyruk engelleri: {result.blockers.join(" ")}</p>}
              <p className="text-xs text-muted">Hesaplandı: {new Date(latest.computedAt).toLocaleString("tr-TR")} · Skor satış olasılığı değildir.</p>
            </div>
          ) : (
            <p className="mt-2 text-sm text-muted">Henüz skorlanmadı. Aşağıda kanıta dayalı faktör değerlerini girin.</p>
          )}
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-muted">Ürüne dönüştür</p>
          {product ? (
            <div className="mt-2 space-y-2 text-sm">
              <p>
                Ürün: <span className="font-mono">{product.sku}</span> {product.name}
              </p>
              <div className="flex gap-2">
                <LinkButton href={`/design-studio/${product.id}`}>Tasarım stüdyosu</LinkButton>
                <LinkButton variant="secondary" href={`/products/${product.id}`}>
                  Ürün kartı
                </LinkButton>
              </div>
            </div>
          ) : opp.status === "REJECTED" || opp.status === "ARCHIVED" ? (
            <p className="mt-2 text-sm text-muted">Reddedilen/arşivlenen fırsat ürüne dönüştürülmez. Durumu &quot;Açık&quot; yapın.</p>
          ) : (
            <div className="mt-2">
              <ActionForm action={convertOpportunityAction.bind(null, id)} submitLabel="Ürün + brief oluştur" className="grid gap-3" resetOnSuccess={false}>
                <Field label="Ürün adı" htmlFor="cv-name">
                  <Input id="cv-name" name="name" defaultValue={opp.concept.slice(0, 120)} required />
                </Field>
              </ActionForm>
              <p className="mt-2 text-xs text-muted">
                Ürün, skora göre &quot;Araştırıldı&quot; veya &quot;Doğrulandı&quot; durumunda açılır; motifler, palet ve farklılaşma Design Version 1 brief&apos;ine taşınır.
              </p>
            </div>
          )}
        </Card>
      </div>

      <Card className="mb-6">
        <CardHeader
          title="Faktör girdileri ve skor hesaplama"
          description={`Değer 0–100 (boş = veri yok). Güven 0–1. Değer girilen her faktör için kanıt/gerekçe zorunlu. Ağırlıklar: ${OPPORTUNITY_FACTORS.map((f) => `${FACTOR_LABELS[f]} ${weights[f]}`).join(" · ")}`}
        />
        <div className="p-5">
          <ActionForm action={scoreOpportunityAction.bind(null, id)} submitLabel="Skoru hesapla ve kaydet" className="grid gap-x-4 gap-y-3 md:grid-cols-12" resetOnSuccess={false}>
            {OPPORTUNITY_FACTORS.map((f) => {
              const prev = latest?.factorInputs[f];
              return (
                <div key={f} className="contents" data-factor={f}>
                  <div className="md:col-span-3">
                    <p className="text-sm font-medium">
                      {FACTOR_LABELS[f]} <span className="text-xs text-muted">(ağırlık {weights[f]})</span>
                    </p>
                    <p className="text-xs text-muted">{FACTOR_HINTS[f]}</p>
                  </div>
                  <div className="md:col-span-2">
                    <Input name={`${f}_value`} inputMode="decimal" placeholder="0–100" defaultValue={prev?.value ?? ""} aria-label={`${FACTOR_LABELS[f]} değeri`} />
                  </div>
                  <div className="md:col-span-2">
                    <Input name={`${f}_confidence`} inputMode="decimal" placeholder="Güven 0–1" defaultValue={prev?.confidence ?? ""} aria-label={`${FACTOR_LABELS[f]} güveni`} />
                  </div>
                  <div className="md:col-span-5">
                    <Input name={`${f}_source`} placeholder="Kanıt / gerekçe (ör. eRank 2026-12-01: 2.4k aylık arama)" defaultValue={prev?.source ?? ""} aria-label={`${FACTOR_LABELS[f]} kanıtı`} />
                  </div>
                </div>
              );
            })}
          </ActionForm>
          <div className="mt-4">
            <IntegrationStatus keys={["anthropic"]}>
              Claude anahtarı girildiğinde kanıtlardan faktör önerisi taslağı eklenecek; öneriler yine sizin onayınızla kaydedilir. Şu an tüm değerler sizin girdinizdir.
            </IntegrationStatus>
          </div>
        </div>
      </Card>

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title={`Bağlı kanıtlar (${linked.length})`} description="Kanıtları aşağıdaki düzenleme formundan bağlayın." />
          {linked.length === 0 ? (
            <EmptyState title="Kanıt bağlanmadı">Kanıtsız fırsat yalnızca hipotezdir.</EmptyState>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {linked.map((l) => (
                <li key={`${l.ref.type}-${l.ref.id}`} className="flex flex-wrap items-center gap-2 px-5 py-2">
                  <Badge>{l.kind}</Badge>
                  {l.label ?? <span className="text-burgundy">Kayıt silinmiş</span>}
                  {l.est !== undefined && <EstimateBadge isEstimate={l.est} />}
                  <span className="text-xs text-muted">{fmtDate(l.date)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Skor geçmişi" description="Her hesaplama ayrı saklanır (ağırlıkların backtesting'i için)." />
          {scores.length === 0 ? (
            <EmptyState title="Kayıt yok" />
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
                <tr>
                  <th className="px-4 py-2">Tarih</th>
                  <th className="px-4 py-2">Skor</th>
                  <th className="px-4 py-2">Güven</th>
                  <th className="px-4 py-2">Kapsam</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {scores.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-2">{new Date(s.computedAt).toLocaleString("tr-TR")}</td>
                    <td className="px-4 py-2">
                      <ScoreBadge score={s.opportunityScore} classification={s.classification} provisional={s.provisional} />
                    </td>
                    <td className="px-4 py-2">{fmtNum(s.dataConfidence, 1)}</td>
                    <td className="px-4 py-2">%{s.coveragePct}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader title="Fırsat brief'i" description="Spec §11 alanları. Motifler ve palet İngilizce yazılırsa doğrudan tasarım promptuna taşınır." />
        <div className="p-6">
          <ActionForm action={updateOpportunityAction.bind(null, id)} resetOnSuccess={false}>
            <OpportunityFields o={opp} options={options} productTypes={productTypesFor((await getActiveShop()).businessType)} />
          </ActionForm>
        </div>
        {opp.status !== "CONVERTED" && (
          <div className="border-t border-line px-6 py-3">
            <form action={deleteOpportunityAction.bind(null, id)}>
              <Button variant="ghost" className="text-xs text-burgundy">
                Fırsatı sil
              </Button>
            </form>
          </div>
        )}
      </Card>
      {opp.status === "CONVERTED" && (
        <div className="mt-4">
          <Notice tone="green" title="Bu fırsat ürüne dönüştürüldü">
            Silinemez; izlenebilirlik için saklanır.
          </Notice>
        </div>
      )}
    </div>
  );
}
