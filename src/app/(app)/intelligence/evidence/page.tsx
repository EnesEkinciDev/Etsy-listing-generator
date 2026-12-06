import { addEvidenceAction, deleteEvidenceAction, importEvidenceCsvAction } from "@/app/actions/research";
import { OriginBadge } from "@/components/badges";
import { IntelligenceNav } from "@/components/research/sub-nav";
import { CsvFields, DataSourceSelect, EstimateBadge, EstimateSelect, fmtDate, fmtNum, pct } from "@/components/research/shared";
import { ActionForm } from "@/components/settings-forms";
import { Button, Card, CardHeader, EmptyState, Field, Input, PageHeader, Textarea } from "@/components/ui";
import { getRepository } from "@/lib/data";

export const metadata = { title: "Pazar kanıtları" };

export default async function EvidencePage({ searchParams }: PageProps<"/intelligence/evidence">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().toLowerCase() : "";
  const repo = await getRepository();
  const [sources, all] = await Promise.all([repo.list("dataSources"), repo.list("marketResearch")]);
  const rows = q ? all.filter((e) => [e.keyword ?? "", e.category ?? "", e.metricName].some((x) => x.toLowerCase().includes(q))) : all;
  const sourceName = new Map(sources.map((s) => [s.id, s.name]));
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="max-w-7xl">
      <PageHeader title="Pazar araştırması" description="Pazar kanıtları: tek tek metrik gözlemleri. Fırsatlar bu kayıtlara bağlanır." />
      <IntelligenceNav active="/intelligence/evidence" />

      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Kanıt ekle" description="Kaynak, tarih, metrik tanımı ve gerçek/tahmin bilgisi zorunludur. Değer bilinmiyorsa kaydetmeyin; sıfır yazmayın." />
          <div className="p-5">
            <ActionForm action={addEvidenceAction} submitLabel="Kanıtı kaydet" className="grid gap-4 md:grid-cols-3">
              <Field label="Metrik adı" htmlFor="ev-metric">
                <Input id="ev-metric" name="metricName" required placeholder="search_volume" />
              </Field>
              <Field label="Metrik değeri" htmlFor="ev-value">
                <Input id="ev-value" name="metricValue" inputMode="decimal" placeholder="Sayı (boş bırakılabilir)" />
              </Field>
              <Field label="Metin değeri" htmlFor="ev-text">
                <Input id="ev-text" name="metricText" placeholder="Ör. Bestseller etiketi var" />
              </Field>
              <div className="md:col-span-3">
                <Field label="Metrik tanımı" htmlFor="ev-def" hint="Sağlayıcının bu sayıyı nasıl tanımladığı (ör. eRank: aylık Etsy arama tahmini).">
                  <Textarea id="ev-def" name="metricDefinition" rows={2} required />
                </Field>
              </div>
              <Field label="Anahtar kelime" htmlFor="ev-kw">
                <Input id="ev-kw" name="keyword" placeholder="dark floral wallpaper" />
              </Field>
              <Field label="Kategori" htmlFor="ev-cat">
                <Input id="ev-cat" name="category" placeholder="Botanical Wallpaper" />
              </Field>
              <Field label="Pazar" htmlFor="ev-market">
                <Input id="ev-market" name="market" defaultValue="US" maxLength={2} />
              </Field>
              <Field label="Toplama tarihi" htmlFor="ev-date">
                <Input id="ev-date" name="collectedAt" type="date" defaultValue={today} required />
              </Field>
              <EstimateSelect />
              <Field label="Güven (0–1 veya %)" htmlFor="ev-conf">
                <Input id="ev-conf" name="confidence" inputMode="decimal" placeholder="0.6" />
              </Field>
              <Field label="Kaynak URL" htmlFor="ev-url">
                <Input id="ev-url" name="sourceUrl" type="url" placeholder="https://…" />
              </Field>
              <DataSourceSelect sources={sources} />
            </ActionForm>
          </div>
        </Card>
        <Card>
          <CardHeader title="CSV ile içe aktar" description="eRank, Alura, EverBee, Google Trends vb. dışa aktarımlarını şablona uyarlayın." />
          <div className="p-5">
            <ActionForm action={importEvidenceCsvAction} submitLabel="İçe aktar" className="grid gap-4">
              <CsvFields template="evidence" sources={sources} />
            </ActionForm>
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader
          title={`Kanıtlar (${rows.length}${q ? ` / ${all.length}` : ""})`}
          action={
            <form className="flex gap-2" role="search">
              <Input name="q" defaultValue={q} placeholder="Keyword, kategori, metrik…" aria-label="Kanıtlarda ara" className="w-56" />
              <Button variant="secondary">Filtrele</Button>
            </form>
          }
        />
        {rows.length === 0 ? (
          <EmptyState title="Kanıt yok">Henüz pazar kanıtı girilmedi. Hiçbir metrik varsayılan veya örnek değerle doldurulmaz.</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
                <tr>
                  <th className="px-4 py-2">Tarih</th>
                  <th className="px-4 py-2">Keyword / kategori</th>
                  <th className="px-4 py-2">Metrik</th>
                  <th className="px-4 py-2">Değer</th>
                  <th className="px-4 py-2">Tür</th>
                  <th className="px-4 py-2">Güven</th>
                  <th className="px-4 py-2">Kaynak</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((e) => (
                  <tr key={e.id} data-evidence={e.metricName}>
                    <td className="whitespace-nowrap px-4 py-2">{fmtDate(e.collectedAt)}</td>
                    <td className="px-4 py-2">
                      {e.keyword ?? "—"}
                      {e.category && <span className="block text-xs text-muted">{e.category}</span>}
                      <span className="text-xs text-muted">{e.market}</span>
                    </td>
                    <td className="px-4 py-2">
                      <span className="font-mono text-xs">{e.metricName}</span>
                      <span className="block max-w-xs text-xs text-muted">{e.metricDefinition}</span>
                    </td>
                    <td className="px-4 py-2 tabular-nums">{e.metricValue !== null ? fmtNum(e.metricValue) : e.metricText}</td>
                    <td className="px-4 py-2">
                      <EstimateBadge isEstimate={e.isEstimate} /> <OriginBadge origin={e.origin} />
                    </td>
                    <td className="px-4 py-2">{pct(e.confidence)}</td>
                    <td className="px-4 py-2 text-xs">
                      {e.dataSourceId ? sourceName.get(e.dataSourceId) ?? "—" : "—"}
                      {e.sourceUrl && (
                        <a className="block text-teal underline" href={e.sourceUrl} target="_blank" rel="noreferrer">
                          bağlantı
                        </a>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <form action={deleteEvidenceAction.bind(null, e.id)}>
                        <Button variant="ghost" className="text-xs text-burgundy">
                          Sil
                        </Button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
