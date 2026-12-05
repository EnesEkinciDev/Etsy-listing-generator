import Link from "next/link";
import { createBoardAction, deleteBoardAction, importPinMetricsCsvAction } from "@/app/actions/pinterest";
import { fmtPct, fmtWhen } from "@/components/pinterest/shared";
import { CsvFields, IntegrationStatus } from "@/components/research/shared";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Card, CardHeader, EmptyState, Field, Input, Notice, PageHeader, Stat } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { getActiveShop } from "@/lib/data/shops";
import { PIN_CONTENT_TYPE_LABELS, PIN_STATUSES, PIN_STATUS_LABELS, SCHEDULE_TZ, localParts, summarizePinMetrics } from "@/lib/domain/pinterest";
import { isFigureType } from "@/lib/domain/shops";
import { PRODUCT_TYPE_LABELS } from "@/lib/domain/types";

export const metadata = { title: "Pinterest" };

export default async function PinterestPage() {
  const repo = await getRepository();
  const shop = await getActiveShop();
  const [products, pins, boards, metrics, mockups] = await Promise.all([
    repo.listProducts({}),
    repo.list("pinterestContent", { limit: 5000 }),
    repo.list("pinterestBoards", { limit: 500 }),
    repo.list("pinMetrics", { limit: 20000 }),
    repo.list("mockupAssets", { limit: 5000 }),
  ]);
  const figureShop = shop.businessType === "FIGURE_3D";
  const wallpaper = products.filter((p) => p.status !== "ARCHIVED" && !isFigureType(p.productType));
  const byStatus = Object.fromEntries(PIN_STATUSES.map((s) => [s, pins.filter((p) => p.status === s).length])) as Record<(typeof PIN_STATUSES)[number], number>;
  const now = new Date().getTime();
  const upcoming = pins
    .filter((p) => p.status === "SCHEDULED" && p.scheduledFor && Date.parse(p.scheduledFor) >= now - 86_400_000 && Date.parse(p.scheduledFor) <= now + 14 * 86_400_000)
    .sort((a, b) => a.scheduledFor!.localeCompare(b.scheduledFor!));
  const days = new Map<string, typeof upcoming>();
  for (const p of upcoming) {
    const lp = localParts(p.scheduledFor!, SCHEDULE_TZ);
    const key = `${lp.y}-${String(lp.m).padStart(2, "0")}-${String(lp.d).padStart(2, "0")} (${lp.weekday})`;
    days.set(key, [...(days.get(key) ?? []), p]);
  }
  const published = pins.filter((p) => p.status === "PUBLISHED");
  const productName = (id: string) => products.find((p) => p.id === id)?.name ?? "—";

  return (
    <div className="max-w-7xl">
      <PageHeader
        title="Pinterest Marketing Studio"
        description="Her ürün için içerik paketi (başlık, açıklama, anahtar ifadeler, pano, alt text, UTM'li hedef bağlantı), onay, zamanlama ve performans takibi. Görseller onaylı mockup'lardır; desen değiştirilmez."
      />
      <div className="mb-6">
        <IntegrationStatus keys={["pinterest", "make"]}>
          Pinterest API bağlı olmadığı için sistem pin yayınlamaz ve yayın yapmış gibi davranmaz. Onaylı ve zamanlanmış pin, Make.com webhook&apos;u girildiyse sizin tıklamanızla
          Make senaryosuna gönderilir; yoksa görseli ve metni indirip Pinterest&apos;te kendiniz paylaşırsınız. Her iki durumda da yayını pin bağlantısını girerek siz teyit edersiniz.
        </IntegrationStatus>
      </div>

      {figureShop && (
        <div className="mb-6">
          <Notice tone="amber" title="Figür mağazası">
            Pinterest içerik paketi şimdilik duvar kâğıdı ürünleri içindir: pin görseli onaylı oda mockup&apos;ından gelir ve figür hattında mockup akışı yok.
          </Notice>
        </div>
      )}

      <ol className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-6" data-testid="pin-pipeline">
        {(["DRAFT", "APPROVED", "SCHEDULED", "PUBLISHED", "FAILED", "ARCHIVED"] as const).map((s) => (
          <li key={s}>
            <Stat label={PIN_STATUS_LABELS[s]} value={byStatus[s]} />
          </li>
        ))}
      </ol>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Ürünler" description="Pin paketi için güncel tasarım sürümünde en az bir onaylı mockup gerekir. 2:3 dikey (1000×1500) mockup Pinterest için ayrıca render edilir; 4:3 görsel kırpılmaz." />
          {wallpaper.length === 0 ? (
            <EmptyState title="Duvar kâğıdı ürünü yok" />
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
                <tr>
                  <th className="px-4 py-2">Ürün</th>
                  <th className="px-4 py-2">Onaylı görsel</th>
                  <th className="px-4 py-2">Pinler</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {wallpaper.map((p) => {
                  const imgs = mockups.filter((m) => m.productId === p.id && m.status === "APPROVED" && m.designVersion === p.designVersion);
                  const own = pins.filter((x) => x.productId === p.id && x.status !== "ARCHIVED");
                  return (
                    <tr key={p.id} data-pin-product={p.sku}>
                      <td className="px-4 py-2">
                        <Link className="font-medium text-teal hover:underline" href={`/pinterest/${p.id}`}>
                          {p.name}
                        </Link>
                        <span className="block font-mono text-xs text-muted">
                          {p.sku} · {PRODUCT_TYPE_LABELS[p.productType]}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-xs">
                        {imgs.length === 0 ? (
                          <span className="text-muted">Yok</span>
                        ) : (
                          <>
                            {imgs.length} · 2:3: {imgs.filter((m) => m.format === "PORTRAIT_2_3").length}
                          </>
                        )}
                      </td>
                      <td className="px-4 py-2 text-xs">
                        {own.length === 0 ? (
                          <span className="text-muted">—</span>
                        ) : (
                          <span className="flex flex-wrap gap-1">
                            {PIN_STATUSES.filter((s) => own.some((x) => x.status === s)).map((s) => (
                              <Badge key={s}>
                                {PIN_STATUS_LABELS[s]}: {own.filter((x) => x.status === s).length}
                              </Badge>
                            ))}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>

        <Card>
          <CardHeader title="Takvim (14 gün)" description="ABD Doğu saati (ET). Zamanlanmış pin kendiliğinden yayınlanmaz." />
          <div className="p-5 text-sm" data-testid="pin-calendar">
            {days.size === 0 ? (
              <p className="text-muted">Zamanlanmış pin yok.</p>
            ) : (
              <ul className="space-y-3">
                {[...days.entries()].map(([d, list]) => (
                  <li key={d}>
                    <p className="text-xs font-medium uppercase tracking-wide text-muted">{d}</p>
                    <ul className="mt-1 space-y-1">
                      {list.map((p) => (
                        <li key={p.id} className="text-xs">
                          <Link className="text-teal hover:underline" href={`/pinterest/${p.productId}#pin-${p.id}`}>
                            {fmtWhen(p.scheduledFor)} · {p.title}
                          </Link>
                          <span className="block text-muted">
                            {productName(p.productId)} · {PIN_CONTENT_TYPE_LABELS[p.contentType]}
                            {p.handoffAt ? " · Make'e gönderildi" : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader title="Performans" description="Yalnızca yayınlandı olarak işaretlenen pinler. Eksik metrik “Veri yok” gösterilir, 0 sayılmaz. Oranlar yalnızca iki alanın da bulunduğu dönemlerden hesaplanır." />
        {published.length === 0 ? (
          <EmptyState title="Yayınlanmış pin yok">Pini Pinterest&apos;te paylaştıktan sonra ürün sayfasında pin bağlantısıyla “Yayınlandı” olarak işaretleyin.</EmptyState>
        ) : (
          <table className="w-full text-sm" data-testid="pin-performance">
            <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
              <tr>
                <th className="px-4 py-2">Pin</th>
                <th className="px-4 py-2">Gösterim</th>
                <th className="px-4 py-2">Kaydetme</th>
                <th className="px-4 py-2">Pin tık.</th>
                <th className="px-4 py-2">Dış tık.</th>
                <th className="px-4 py-2">Dış tık. oranı</th>
                <th className="px-4 py-2">Kaydetme oranı</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {published.map((p) => {
                const s = summarizePinMetrics(metrics.filter((m) => m.contentId === p.id));
                const v = (n: number | null) => (n === null ? <span className="text-muted">Veri yok</span> : n.toLocaleString("en-US"));
                return (
                  <tr key={p.id}>
                    <td className="px-4 py-2">
                      <Link className="text-teal hover:underline" href={`/pinterest/${p.productId}#pin-${p.id}`}>
                        {p.title}
                      </Link>
                      <span className="block text-xs text-muted">
                        {productName(p.productId)} · {s.periods} dönem
                      </span>
                    </td>
                    <td className="px-4 py-2">{v(s.impressions)}</td>
                    <td className="px-4 py-2">{v(s.saves)}</td>
                    <td className="px-4 py-2">{v(s.pinClicks)}</td>
                    <td className="px-4 py-2">{v(s.outboundClicks)}</td>
                    <td className="px-4 py-2">{fmtPct(s.outboundCtr)}</td>
                    <td className="px-4 py-2">{fmtPct(s.saveRate)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <div className="border-t border-line p-5">
          <p className="mb-3 text-sm font-medium">Performans CSV&apos;si içe aktar</p>
          <p className="mb-3 text-xs text-muted">
            Pinterest Analytics&apos;ten aldığınız değerleri şablona yazın. <span className="font-mono">pin</span> sütunu pin bağlantısı veya numarasıdır; boş hücre “veri yok” kabul edilir.
            Etsy istatistiklerinin UTM parametrelerini raporladığı doğrulanmadı; UTM, bağlantıların kendi takibiniz içindir.
          </p>
          <ActionForm action={importPinMetricsCsvAction} submitLabel="İçe aktar" className="grid gap-3 md:grid-cols-2">
            <CsvFields template="pinterest-pin-metrics" />
          </ActionForm>
        </div>
      </Card>

      <Card className="mt-6">
        <CardHeader title="Panolar" description="Mağazanın Pinterest panoları (elle girilir). Konu kelimeleri pin içeriğiyle eşleşen pano otomatik önerilir." />
        <div className="grid gap-6 p-5 md:grid-cols-2">
          <ul className="space-y-2 text-sm" data-testid="pin-boards">
            {boards.length === 0 && <li className="text-muted">Henüz pano yok. Pin taslakları pano adı önerisiyle oluşturulur.</li>}
            {boards.map((b) => (
              <li key={b.id} className="flex items-start justify-between gap-3 rounded-md border border-line p-3">
                <div>
                  <p className="font-medium">{b.name}</p>
                  {b.description && <p className="text-xs text-muted">{b.description}</p>}
                  {b.topics.length > 0 && <p className="text-xs text-muted">Konular: {b.topics.join(", ")}</p>}
                </div>
                <ActionForm action={deleteBoardAction.bind(null, b.id)} submitLabel="Sil" className="flex items-center gap-2" variant="secondary">
                  {null}
                </ActionForm>
              </li>
            ))}
          </ul>
          <ActionForm action={createBoardAction} submitLabel="Pano ekle" className="grid gap-3">
            <Field label="Pano adı" htmlFor="b-name">
              <Input id="b-name" name="name" required maxLength={100} placeholder="Dark Floral Wallpaper Ideas" />
            </Field>
            <Field label="Konu kelimeleri" htmlFor="b-topics" hint="Virgülle ayırın, ör. floral, bedroom, moody">
              <Input id="b-topics" name="topics" />
            </Field>
            <Field label="Açıklama (EN, isteğe bağlı)" htmlFor="b-desc">
              <Input id="b-desc" name="description" maxLength={500} />
            </Field>
            <Field label="Pinterest pano ID (isteğe bağlı)" htmlFor="b-ext" hint="Make senaryosu pano ID'si bekliyorsa.">
              <Input id="b-ext" name="externalBoardId" maxLength={64} />
            </Field>
          </ActionForm>
        </div>
      </Card>
    </div>
  );
}
