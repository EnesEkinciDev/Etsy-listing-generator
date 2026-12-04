import { addKeywordAction, addKeywordMetricAction, deleteKeywordAction, importKeywordMetricsCsvAction } from "@/app/actions/research";
import { IntelligenceNav } from "@/components/research/sub-nav";
import { CsvFields, DataSourceSelect, EstimateBadge, EstimateSelect, fmtDate, fmtNum, pct } from "@/components/research/shared";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { INTENT_LABELS, KEYWORD_INTENTS, KEYWORD_KIND_LABELS, KEYWORD_KINDS, latestKeywordMetrics } from "@/lib/domain/research";

export const metadata = { title: "Anahtar kelimeler" };

export default async function KeywordsPage() {
  const repo = await getRepository();
  const [sources, keywords, metrics] = await Promise.all([repo.list("dataSources"), repo.list("keywords"), repo.list("keywordMetrics")]);
  const byKeyword = new Map<string, typeof metrics>();
  for (const m of metrics) byKeyword.set(m.keywordId, [...(byKeyword.get(m.keywordId) ?? []), m]);
  const sorted = [...keywords].sort((a, b) => (a.cluster ?? "~").localeCompare(b.cluster ?? "~") || a.phrase.localeCompare(b.phrase));
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="max-w-7xl">
      <PageHeader
        title="İstihbarat"
        description="Keyword Intelligence: her metrik sağlayıcısıyla birlikte saklanır. eRank hacmi ile Alura hacmi aynı sayı kabul edilmez ve toplanmaz."
      />
      <IntelligenceNav active="/intelligence/keywords" />

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Anahtar kelime ekle" description="Küçük harfe çevrilir; aynı pazarda tekrar eklenmez." />
          <div className="p-5">
            <ActionForm action={addKeywordAction} submitLabel="Ekle">
              <Field label="İfade (İngilizce)" htmlFor="kw-phrase">
                <Input id="kw-phrase" name="phrase" required placeholder="moody botanical wallpaper" />
              </Field>
              <Field label="Küme (cluster)" htmlFor="kw-cluster">
                <Input id="kw-cluster" name="cluster" placeholder="dark floral" />
              </Field>
              <Field label="Satın alma niyeti" htmlFor="kw-intent">
                <Select id="kw-intent" name="intent" defaultValue="">
                  <option value="">— Belirlenmedi —</option>
                  {KEYWORD_INTENTS.map((i) => (
                    <option key={i} value={i}>
                      {INTENT_LABELS[i]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Tür" htmlFor="kw-kind">
                <Select id="kw-kind" name="kind" defaultValue="">
                  <option value="">— Belirlenmedi —</option>
                  {KEYWORD_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {KEYWORD_KIND_LABELS[k]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Pazar" htmlFor="kw-market">
                <Input id="kw-market" name="market" defaultValue="US" maxLength={2} />
              </Field>
            </ActionForm>
          </div>
        </Card>
        <Card>
          <CardHeader title="Keyword metrikleri CSV" description="Satır başına: ifade + sağlayıcı + metrik. Keyword yoksa oluşturulur; mevcut sınıflandırma ezilmez." />
          <div className="p-5">
            <ActionForm action={importKeywordMetricsCsvAction} submitLabel="İçe aktar" className="grid gap-4">
              <CsvFields template="keyword-metrics" sources={sources} />
            </ActionForm>
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader title={`Anahtar kelimeler (${keywords.length})`} description="Her sağlayıcı/metrik çifti için en son değer gösterilir; geçmiş korunur." />
        {keywords.length === 0 ? (
          <EmptyState title="Anahtar kelime yok" />
        ) : (
          <ul className="divide-y divide-line">
            {sorted.map((k) => {
              const latest = latestKeywordMetrics(byKeyword.get(k.id) ?? []);
              return (
                <li key={k.id} className="px-5 py-3" data-keyword={k.phrase}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm">
                      <span className="font-medium">{k.phrase}</span> <span className="text-xs text-muted">{k.market}</span>{" "}
                      {k.cluster && <Badge>{k.cluster}</Badge>} {k.intent && <Badge tone={k.intent === "PURCHASE" ? "green" : "neutral"}>{INTENT_LABELS[k.intent]}</Badge>}{" "}
                      {k.kind && <Badge tone="teal">{KEYWORD_KIND_LABELS[k.kind]}</Badge>}
                    </p>
                    <form action={deleteKeywordAction.bind(null, k.id)}>
                      <Button variant="ghost" className="text-xs text-burgundy">
                        Sil
                      </Button>
                    </form>
                  </div>
                  {latest.length === 0 ? (
                    <p className="text-xs text-muted">Metrik yok (Veri yok).</p>
                  ) : (
                    <table className="mt-1 w-full text-xs">
                      <tbody>
                        {latest.map((m) => (
                          <tr key={m.id} className="border-t border-line/60">
                            <td className="py-1 pr-3 font-medium">{m.provider}</td>
                            <td className="py-1 pr-3 font-mono">{m.metricName}</td>
                            <td className="py-1 pr-3 tabular-nums">{fmtNum(m.metricValue)}</td>
                            <td className="py-1 pr-3">
                              <EstimateBadge isEstimate={m.isEstimate} />
                            </td>
                            <td className="py-1 pr-3">güven {pct(m.confidence)}</td>
                            <td className="py-1 pr-3 text-muted">{fmtDate(m.collectedAt)}</td>
                            <td className="py-1 text-muted">{m.metricDefinition}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  <details className="mt-2">
                    <summary className="cursor-pointer text-xs text-teal">Metrik ekle</summary>
                    <div className="mt-2 rounded-md border border-line p-3">
                      <ActionForm action={addKeywordMetricAction.bind(null, k.id)} submitLabel="Metriği kaydet" className="grid gap-3 md:grid-cols-4">
                        <Field label="Sağlayıcı" htmlFor={`p-${k.id}`}>
                          <Input id={`p-${k.id}`} name="provider" required placeholder="eRank" />
                        </Field>
                        <Field label="Metrik" htmlFor={`m-${k.id}`}>
                          <Input id={`m-${k.id}`} name="metricName" required placeholder="avg_searches" />
                        </Field>
                        <Field label="Değer" htmlFor={`v-${k.id}`}>
                          <Input id={`v-${k.id}`} name="metricValue" inputMode="decimal" />
                        </Field>
                        <Field label="Tarih" htmlFor={`d-${k.id}`}>
                          <Input id={`d-${k.id}`} name="collectedAt" type="date" defaultValue={today} required />
                        </Field>
                        <Field label="Tanım" htmlFor={`def-${k.id}`}>
                          <Input id={`def-${k.id}`} name="metricDefinition" placeholder="Sağlayıcının tanımı" />
                        </Field>
                        <EstimateSelect id={`e-${k.id}`} />
                        <Field label="Güven" htmlFor={`c-${k.id}`}>
                          <Input id={`c-${k.id}`} name="confidence" inputMode="decimal" placeholder="0.5" />
                        </Field>
                        <DataSourceSelect sources={sources} id={`ds-${k.id}`} />
                      </ActionForm>
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
