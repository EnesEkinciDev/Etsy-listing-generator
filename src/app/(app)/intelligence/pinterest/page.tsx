import { addPinterestTrendAction, deletePinterestTrendAction, importPinterestCsvAction } from "@/app/actions/research";
import { OriginBadge } from "@/components/badges";
import { IntelligenceNav } from "@/components/research/sub-nav";
import { CsvFields, EstimateBadge, EstimateSelect, fmtDate, fmtNum, IntegrationStatus, pct } from "@/components/research/shared";
import { ActionForm } from "@/components/settings-forms";
import { Button, Card, CardHeader, EmptyState, Field, Input, Notice, PageHeader } from "@/components/ui";
import { getRepository } from "@/lib/data";

export const metadata = { title: "Pinterest trendleri" };

const AREAS = ["Moody interiors", "English country interiors", "Dark academia", "Nursery room ideas", "Vintage floral", "Powder room wallpaper", "Dining room wallpaper", "Statement walls", "Heritage interiors"];

export default async function PinterestTrendsPage() {
  const repo = await getRepository();
  const trends = await repo.list("pinterestTrends");
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="max-w-7xl">
      <PageHeader title="Pazar araştırması" description="Pinterest'te yükselen görsel trendler ve arama ifadeleri. Pinterest'te popüler olmak Etsy'de satacağı anlamına gelmez; Etsy verisiyle birlikte değerlendirin." />
      <IntelligenceNav active="/intelligence/pinterest" />
      <div className="mb-6 space-y-3">
        <Notice tone="teal" title="Etsy verisiyle birleştirin">
          Pinterest trendi bir fırsatta yalnızca &quot;Pinterest trend uyumu&quot; faktörüne kanıt olur; talep, rekabet, üretim uygunluğu ve kârlılık ayrıca
          değerlendirilir. Erişilemeyen değerler boş bırakılır (bilinmiyor).
        </Notice>
        <IntegrationStatus keys={["pinterest"]}>Pinterest API bağlantısı Faz 6&apos;da; şimdilik trends.pinterest.com gözlemleri manuel veya CSV ile girilir.</IntegrationStatus>
      </div>
      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Trend kaydet" description={`Araştırma alanı örnekleri: ${AREAS.join(", ")}.`} />
          <div className="p-5">
            <ActionForm action={addPinterestTrendAction} submitLabel="Kaydet" className="grid gap-4 md:grid-cols-3">
              <Field label="Terim / arama ifadesi" htmlFor="pt-term">
                <Input id="pt-term" name="term" required placeholder="moody floral bedroom" />
              </Field>
              <Field label="Kategori" htmlFor="pt-cat">
                <Input id="pt-cat" name="category" placeholder="Home decor" />
              </Field>
              <Field label="Bölge" htmlFor="pt-region">
                <Input id="pt-region" name="region" defaultValue="US" maxLength={2} />
              </Field>
              <Field label="Trend endeksi" htmlFor="pt-index">
                <Input id="pt-index" name="trendIndex" inputMode="decimal" placeholder="Boş = bilinmiyor" />
              </Field>
              <Field label="Büyüme %" htmlFor="pt-growth">
                <Input id="pt-growth" name="growthPct" inputMode="decimal" placeholder="Ör. 35" />
              </Field>
              <Field label="Gözlem tarihi" htmlFor="pt-date">
                <Input id="pt-date" name="observedAt" type="date" defaultValue={today} required />
              </Field>
              <Field label="Renk paleti (virgülle)" htmlFor="pt-pal">
                <Input id="pt-pal" name="colorPalette" placeholder="#2B2A28, sage, blush" />
              </Field>
              <EstimateSelect id="pt-est" />
              <Field label="Güven" htmlFor="pt-conf">
                <Input id="pt-conf" name="confidence" inputMode="decimal" placeholder="0.5" />
              </Field>
              <div className="md:col-span-3">
                <Field label="Kaynak URL" htmlFor="pt-url">
                  <Input id="pt-url" name="sourceUrl" type="url" placeholder="https://trends.pinterest.com/…" />
                </Field>
              </div>
            </ActionForm>
          </div>
        </Card>
        <Card>
          <CardHeader title="CSV ile içe aktar" />
          <div className="p-5">
            <ActionForm action={importPinterestCsvAction} submitLabel="İçe aktar" className="grid gap-4">
              <CsvFields template="pinterest" />
            </ActionForm>
          </div>
        </Card>
      </div>
      <Card>
        <CardHeader title={`Trendler (${trends.length})`} />
        {trends.length === 0 ? (
          <EmptyState title="Trend kaydı yok" />
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
              <tr>
                <th className="px-4 py-2">Tarih</th>
                <th className="px-4 py-2">Terim</th>
                <th className="px-4 py-2">Endeks</th>
                <th className="px-4 py-2">Büyüme</th>
                <th className="px-4 py-2">Palet</th>
                <th className="px-4 py-2">Tür / güven</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {trends.map((t) => (
                <tr key={t.id} data-trend={t.term}>
                  <td className="whitespace-nowrap px-4 py-2">{fmtDate(t.observedAt)}</td>
                  <td className="px-4 py-2">
                    {t.term} <span className="text-xs text-muted">{t.region}</span>
                    {t.category && <span className="block text-xs text-muted">{t.category}</span>}
                    {t.sourceUrl && (
                      <a className="text-xs text-teal underline" href={t.sourceUrl} target="_blank" rel="noreferrer">
                        kaynak
                      </a>
                    )}
                  </td>
                  <td className="px-4 py-2">{fmtNum(t.trendIndex)}</td>
                  <td className="px-4 py-2">{t.growthPct === null ? "Veri yok" : `%${fmtNum(t.growthPct, 1)}`}</td>
                  <td className="px-4 py-2">
                    <span className="flex flex-wrap gap-1">
                      {t.colorPalette.map((c) => (
                        <span key={c} className="inline-flex items-center gap-1 text-xs">
                          {/^#[0-9a-f]{6}$/i.test(c) && <span className="inline-block h-3 w-3 rounded-sm border border-line" style={{ background: c }} />}
                          {c}
                        </span>
                      ))}
                    </span>
                  </td>
                  <td className="px-4 py-2">
                    <EstimateBadge isEstimate={t.isEstimate} /> {pct(t.confidence)} <OriginBadge origin={t.origin} />
                  </td>
                  <td className="px-4 py-2 text-right">
                    <form action={deletePinterestTrendAction.bind(null, t.id)}>
                      <Button variant="ghost" className="text-xs text-burgundy">
                        Sil
                      </Button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
