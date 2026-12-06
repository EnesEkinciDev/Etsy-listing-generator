import { createDataSourceAction, deleteDataSourceAction } from "@/app/actions/research";
import { IntelligenceNav } from "@/components/research/sub-nav";
import { fmtDate, IntegrationStatus } from "@/components/research/shared";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, LinkButton, Notice, PageHeader, Select, Stat, Textarea } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { DATA_SOURCE_KIND_LABELS, DATA_SOURCE_KINDS } from "@/lib/domain/research";

export const metadata = { title: "Pazar araştırması" };

/** Spec §7'de sayılan kaynaklar — erişim durumu kullanıcıya bağlıdır, burada yalnızca yönlendirme. */
const SOURCE_GUIDE = [
  ["Etsy Open API v3", "Etsy geliştirici anahtarı girildiğinde (henüz yok). Şimdilik ilan gözlemleri manuel/CSV."],
  ["Etsy Shop Stats / Ads raporları", "Mağaza panelinden dışa aktarılan CSV → Pazar kanıtları veya Analitik içe aktarma."],
  ["eRank, Alura, EverBee, Marmalead", "Abone olduğunuz araçtan dışa aktarılan keyword/ilan CSV'leri. Sağlayıcı adı ve metrik tanımı ayrı saklanır."],
  ["Pinterest Trends", "trends.pinterest.com'da gördüğünüz değerler manuel veya CSV ile; Pinterest API anahtarı Faz 6'da."],
  ["Google Trends / Keyword Planner", "Dışa aktarılan CSV → Pazar kanıtları (Google hacmi Etsy hacmiyle aynı metrik sayılmaz)."],
] as const;

export default async function IntelligencePage() {
  const repo = await getRepository();
  const [sources, evidence, keywords, competitors, listings, snapshots, trends] = await Promise.all([
    repo.list("dataSources"),
    repo.list("marketResearch"),
    repo.list("keywords"),
    repo.list("competitors"),
    repo.list("competitorListings"),
    repo.list("competitorSnapshots"),
    repo.list("pinterestTrends"),
  ]);
  const estimates = evidence.filter((e) => e.isEstimate).length;
  const benchmarkOnly = competitors.length > 0 && competitors.every((c) => c.isBenchmark);

  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Pazar araştırması"
        description="Etsy ve Pinterest'te neyin sattığını, hangi kelimelerin arandığını ve rakiplerin ne yaptığını buraya kaydedin. Her kayıt kaynağı ve tarihiyle saklanır; tahmin ile gerçek veri ayrı tutulur."
        action={<LinkButton href="/opportunities/new">Kanıttan fırsat oluştur</LinkButton>}
      />
      <IntelligenceNav active="/intelligence" />

      <div className="mb-6 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Veri kaynağı" value={sources.length} />
        <Stat label="Pazar kanıtı" value={evidence.length} sub={evidence.length ? `${estimates} tahmin` : undefined} />
        <Stat label="Anahtar kelime" value={keywords.length} />
        <Stat label="Rakip mağaza" value={competitors.length} />
        <Stat label="Rakip ilan" value={listings.length} sub={`${snapshots.length} gözlem`} />
        <Stat label="Pinterest trendi" value={trends.length} />
      </div>

      {benchmarkOnly && (
        <div className="mb-6">
          <Notice title="Rakip listesi yalnızca benchmark mağazadan oluşuyor">
            Benchmark mağaza (ör. RoomBloomArt) tek rakip veya tek doğruluk kaynağı olarak kullanılmamalı. Farklı segmentlerden rakip ekleyin.
          </Notice>
        </div>
      )}

      <div className="mb-6">
        <IntegrationStatus keys={["etsy", "anthropic"]}>
          Etsy anahtarı olmadan sistem Etsy&apos;den veri çekmiş gibi davranmaz; tüm araştırma verisi manuel giriş veya yetkili araçlardan alınan CSV&apos;lerle
          çalışır. Claude anahtarı girildiğinde araştırma özetleri sonraki adımda eklenecek.
        </IntegrationStatus>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader title="Veri kaynakları" description="Her kanıt bir kaynağa bağlanabilir. Erişim şartlarını doğruladığınız kaynakları işaretleyin." />
          {sources.length === 0 ? (
            <EmptyState title="Henüz veri kaynağı yok">Ör. &quot;eRank CSV&quot;, &quot;Etsy arama — manuel gözlem&quot;, &quot;Pinterest Trends&quot;.</EmptyState>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {sources.map((s) => (
                <li key={s.id} className="flex items-start justify-between gap-4 px-5 py-3" data-source={s.name}>
                  <div>
                    <p className="font-medium">
                      {s.name} <Badge>{DATA_SOURCE_KIND_LABELS[s.kind]}</Badge>{" "}
                      {s.termsVerifiedAt ? <Badge tone="green">Şartlar doğrulandı {fmtDate(s.termsVerifiedAt)}</Badge> : <Badge tone="amber">Şartlar doğrulanmadı</Badge>}
                    </p>
                    {s.accessTermsUrl && (
                      <a className="text-xs text-teal underline" href={s.accessTermsUrl} target="_blank" rel="noreferrer">
                        Erişim şartları
                      </a>
                    )}
                    {s.notes && <p className="text-xs text-muted">{s.notes}</p>}
                  </div>
                  <form action={deleteDataSourceAction.bind(null, s.id)}>
                    <Button variant="ghost" className="text-xs text-burgundy" aria-label={`${s.name} kaynağını sil`}>
                      Sil
                    </Button>
                  </form>
                </li>
              ))}
            </ul>
          )}
          <div className="border-t border-line p-5">
            <ActionForm action={createDataSourceAction} submitLabel="Kaynak ekle">
              <Field label="Kaynak adı" htmlFor="ds-name">
                <Input id="ds-name" name="name" required placeholder="eRank CSV" />
              </Field>
              <Field label="Tür" htmlFor="ds-kind">
                <Select id="ds-kind" name="kind" defaultValue="CSV">
                  {DATA_SOURCE_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {DATA_SOURCE_KIND_LABELS[k]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Erişim şartları URL" htmlFor="ds-url">
                <Input id="ds-url" name="accessTermsUrl" type="url" placeholder="https://…" />
              </Field>
              <label className="flex items-center gap-2 self-end pb-2 text-sm">
                <input type="checkbox" name="termsVerified" /> Erişim şartlarını okudum, bu kullanım izinli
              </label>
              <div className="md:col-span-2">
                <Field label="Not" htmlFor="ds-notes">
                  <Textarea id="ds-notes" name="notes" rows={2} />
                </Field>
              </div>
            </ActionForm>
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title="Kaynak rehberi" description="Veri erişimi yoksa manuel giriş veya CSV kullanılır." />
          <ul className="divide-y divide-line text-sm">
            {SOURCE_GUIDE.map(([name, how]) => (
              <li key={name} className="px-5 py-3">
                <p className="font-medium">{name}</p>
                <p className="text-xs text-muted">{how}</p>
              </li>
            ))}
          </ul>
          <div className="border-t border-line px-5 py-3 text-xs text-muted">
            Kurallar: farklı platformların arama hacimleri aynı metrik sayılmaz · sağlayıcı satış tahmini gerçek satış değildir · veri yoksa sayı uydurulmaz ·
            CAPTCHA aşma, limit atlatma veya yetkisiz toplama yok.
          </div>
        </Card>
      </div>
    </div>
  );
}
