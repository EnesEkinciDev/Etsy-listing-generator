import Link from "next/link";
import { clearDemoAction, seedDemoAction } from "@/app/actions/demo";
import { OrdersChart } from "@/components/charts/orders-chart";
import { Badge, Button, Card, CardHeader, EmptyState, LinkButton, Notice, PageHeader, Stat } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { addDays, dailySeries, orderWindow, targetGap, toDateKey, trafficWindow } from "@/lib/domain/metrics";
import { buildTaskBrief } from "@/lib/services/task-brief";
import { buildGettingStarted } from "@/lib/services/getting-started";
import { GettingStarted } from "@/components/getting-started";
import { getActiveShop } from "@/lib/data/shops";
import { getMemberAccess } from "@/lib/auth/access";
import { isPathAllowed } from "@/lib/domain/access";
import { hiddenNavFor } from "@/lib/domain/shops";

export const metadata = { title: "Genel Bakış" };

const usd = (n: number | null) => (n === null ? "—" : n.toLocaleString("en-US", { style: "currency", currency: "USD" }));
const na = "Veri yok";

export default async function DashboardPage({ searchParams }: PageProps<"/">) {
  const sp = await searchParams;
  const includeDemo = sp.demo === "1";
  const repo = await getRepository();
  const today = new Date();
  const since = addDays(today, -120);

  const [shop, access] = await Promise.all([getActiveShop(), getMemberAccess()]);
  const hiddenForShop = hiddenNavFor(shop.businessType);
  const canOpen = (href: string) => !hiddenForShop.some((h) => href.startsWith(h)) && isPathAllowed(access, href);
  const [orders, metrics, brand, products, demoCount, brief, startSteps] = await Promise.all([
    repo.listOrders({ sinceIso: since.toISOString(), includeDemo }),
    repo.listDailyMetrics({ sinceDate: toDateKey(since), includeDemo }),
    repo.getBrandSettings(),
    repo.listProducts({ includeDemo }),
    repo.countDemoRecords(),
    buildTaskBrief(repo),
    buildGettingStarted(repo, shop.businessType, canOpen),
  ]);

  const d1 = orderWindow(orders, today, 1);
  const d7 = orderWindow(orders, today, 7);
  const d30 = orderWindow(orders, today, 30);
  const d90 = orderWindow(orders, today, 90);
  const t30 = trafficWindow(metrics, orders, today, 30);
  const gap = targetGap(d30.avgDailyFullSize, brand.dailyOrderTarget);
  const series = dailySeries(orders, today, 30);
  const hasOrders = orders.length > 0;
  const active = products.filter((p) => ["PUBLISHED", "TESTING", "OPTIMIZING", "WINNER", "SCALING"].includes(p.status)).length;
  const pendingProduction = products.filter((p) => ["DESIGN_PENDING", "PRINT_QC_PENDING", "MOCKUP_PENDING"].includes(p.status)).length;
  const latestActive = [...metrics].sort((a, b) => b.date.localeCompare(a.date)).find((m) => m.activeListings !== null)?.activeListings ?? null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Genel Bakış"
        description={`${shop.name}: mağazanın durumu ve bugünün işleri.`}
        action={
          <div className="flex items-center gap-2">
            {demoCount > 0 && (
              <LinkButton variant="secondary" href={includeDemo ? "/" : "/?demo=1"}>
                {includeDemo ? "Demo verisini gizle" : "Demo verisini göster"}
              </LinkButton>
            )}
          </div>
        }
      />

      {includeDemo && (
        <Notice tone="burgundy" title="DEMO VERİSİ GÖSTERİLİYOR">
          Bu ekrandaki sayılar sentetik demo verisidir ve gerçek mağaza performansını yansıtmaz. Karar vermek için kullanmayın.
        </Notice>
      )}

      <GettingStarted steps={startSteps} shopLabel={shop.name} />

      {!hasOrders && (
        <Card>
          <EmptyState
            title="Henüz gerçek sipariş verisi yok"
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <LinkButton href="/analytics">Sipariş CSV&apos;si içe aktar</LinkButton>
                {demoCount === 0 && (
                  <form action={seedDemoAction}>
                    <Button variant="secondary">Demo verisi oluştur</Button>
                  </form>
                )}
              </div>
            }
          >
            Etsy API bağlantısı kurulmadı. Sipariş ve trafik verilerini CSV ile içe aktarabilirsiniz. Arayüzü denemek için açıkça
            “DEMO” etiketli sentetik veri de oluşturabilirsiniz; demo verisi varsayılan olarak hesaplamalara dahil edilmez.
          </EmptyState>
        </Card>
      )}

      {hasOrders && (
        <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <Stat label="Bugün (tam boy)" value={d1.fullSizeOrders} sub={`${d1.sampleOrders} numune`} />
          <Stat label="Son 7 gün" value={d7.fullSizeOrders} sub={`${d7.sampleOrders} numune · ort. ${d7.avgDailyFullSize}/gün`} />
          <Stat label="Son 30 gün" value={d30.fullSizeOrders} sub={`${d30.sampleOrders} numune · 90 gün ort. ${d90.avgDailyFullSize}/gün`} />
          <Stat label="Ciro (30 gün)" value={usd(d30.revenue)} sub={d30.averageOrderValue !== null ? `Sipariş başı ${usd(d30.averageOrderValue)}` : na} />
          <Stat
            label="Kâr (30 gün)"
            value={usd(d30.contributionProfit)}
            sub={d30.ordersMissingProfit ? `${d30.ordersMissingProfit} siparişin kârı bilinmiyor` : "Sipariş bazlı net katkı"}
            tone={d30.contributionProfit === null ? "muted" : undefined}
          />
          <Stat label="Aktif ilan" value={latestActive ?? active} sub={latestActive !== null ? "Son içe aktarılan değer" : "Sistemdeki yayındaki ürünler"} />
        </section>
      )}

      {/* Trafik ve reklam: yalnızca verisi olan sayılar gösterilir; boşlar tek satırda toplanır. */}
      {(() => {
        const traffic = [
          { label: "Ziyaret (30 gün)", value: t30.visits },
          { label: "Dönüşüm oranı", value: t30.conversionRatePct === null ? null : `%${t30.conversionRatePct}` },
          { label: "Reklam harcaması", value: t30.adSpend === null ? null : usd(t30.adSpend) },
          { label: "Reklamdan satış", value: t30.adRevenue === null ? null : usd(t30.adRevenue) },
          { label: "Reklam getirisi (ROAS)", value: t30.roas },
        ];
        const known = traffic.filter((t) => t.value !== null);
        const missing = traffic.filter((t) => t.value === null);
        return (
          <>
            {known.length > 0 && (
              <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
                {known.map((t) => (
                  <Stat key={t.label} label={t.label} value={t.value} />
                ))}
              </section>
            )}
            {hasOrders && missing.length > 0 && (
              <p className="text-xs text-muted">
                Henüz verisi olmayanlar: {missing.map((t) => t.label).join(", ")}.{" "}
                <Link href="/analytics" className="text-teal hover:underline">
                  Raporlar&apos;dan trafik CSV&apos;si içe aktarın →
                </Link>
              </p>
            )}
          </>
        );
      })()}

      <div className="grid items-start gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Günlük siparişler ve hedef"
            description={`Günlük hedef: ${brand.dailyOrderTarget} tam boy sipariş · 30 gün ortalaması: ${gap.actual}`}
            action={gap.reached ? <Badge tone="green">Hedefte</Badge> : <Badge tone="amber">Hedefe {gap.gap} sipariş/gün</Badge>}
          />
          <div className="p-4">{hasOrders ? <OrdersChart data={series} target={brand.dailyOrderTarget} /> : <EmptyState title="Grafik için sipariş verisi gerekli" />}</div>
        </Card>

        <Card>
          <CardHeader title="Bugünün işleri" description="Sistemdeki gerçek kayıtlardan kural tabanlı olarak türetildi." />
          {brief.length === 0 ? (
            <EmptyState title="Bekleyen kritik iş yok" />
          ) : (
            <ul className="divide-y divide-line">
              {brief.map((b) => (
                <li key={b.title} className="px-5 py-3">
                  <Link href={b.href} className="font-medium hover:text-teal">
                    {b.title}
                  </Link>
                  <p className="mt-0.5 text-xs text-muted">{b.reason}</p>
                  <p className="mt-1 flex flex-wrap gap-1.5 text-[11px] text-muted">
                    <Badge>Kaynak: {b.source}</Badge>
                    <Badge>Etki: {b.impact}</Badge>
                    <Badge tone="teal">Güven: {b.confidence}</Badge>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <Card>
          <CardHeader title="Ürünler" />
          <dl className="grid grid-cols-2 gap-3 p-5 text-sm">
            <dt className="text-muted">Toplam ürün</dt>
            <dd className="text-right font-medium">{products.length}</dd>
            <dt className="text-muted">Yayında / testte</dt>
            <dd className="text-right font-medium">{active}</dd>
            <dt className="text-muted">Bekleyen üretim</dt>
            <dd className="text-right font-medium">{pendingProduction}</dd>
          </dl>
        </Card>
      </div>

      {demoCount > 0 && (
        <form action={clearDemoAction} className="text-right">
          <Button variant="ghost" className="text-xs text-burgundy">
            Demo verisini sil ({demoCount} kayıt)
          </Button>
        </form>
      )}
    </div>
  );
}
