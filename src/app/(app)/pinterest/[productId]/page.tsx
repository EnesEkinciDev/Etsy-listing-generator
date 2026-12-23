import Link from "next/link";
import { notFound } from "next/navigation";
import {
  addPinMetricAction,
  approvePinAction,
  archivePinAction,
  generatePinsAction,
  handoffToMakeAction,
  markPublishedAction,
  savePinAction,
  saveEtsyLinkAction,
  schedulePinAction,
  unschedulePinAction,
} from "@/app/actions/pinterest";
import { StatusBadge } from "@/components/badges";
import { CopyButton } from "@/components/design/copy-button";
import { etInputValue, fmtPct, fmtWhen, PinStatusBadge } from "@/components/pinterest/shared";
import { IntegrationStatus } from "@/components/research/shared";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Card, CardHeader, EmptyState, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { MOCKUP_FORMATS, MOCKUP_ROLE_LABELS } from "@/lib/domain/mockup-scenes";
import {
  PIN_CONTENT_TYPES,
  PIN_CONTENT_TYPE_LABELS,
  PIN_LIMITS,
  PIPELINE_LABELS,
  canTransition,
  checkSchedule,
  pipelineStage,
  suggestScheduleSlots,
  summarizePinMetrics,
} from "@/lib/domain/pinterest";
import { isWallpaperType } from "@/lib/domain/shops";
import { PRODUCT_TYPE_LABELS } from "@/lib/domain/types";
import { requireIntegration } from "@/lib/integrations";
import { loadPinterestContext } from "@/lib/services/pinterest-context";

export const metadata = { title: "Pinterest içerik paketi" };

export default async function PinterestProductPage({ params }: PageProps<"/pinterest/[productId]">) {
  const { productId } = await params;
  const repo = await getRepository();
  const product = await repo.getProduct(productId);
  if (!product) notFound();
  const figure = !isWallpaperType(product.productType);
  const pc = await loadPinterestContext(repo, product);
  const [metrics, make] = await Promise.all([repo.list("pinMetrics", { limit: 20000 }), requireIntegration("make")]);
  const pins = pc.productPins.filter((p) => p.status !== "ARCHIVED");
  const archived = pc.productPins.length - pins.length;
  const nowIso = new Date().toISOString();
  const img = (id: string | null) => (id ? pc.ctx.mockups.find((m) => m.id === id) ?? null : null);

  return (
    <div className="max-w-7xl">
      <PageHeader
        title={product.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono">{product.sku}</span> · {PRODUCT_TYPE_LABELS[product.productType]} · Design v{product.designVersion}
            <StatusBadge status={product.status} />
          </span>
        }
        action={
          <div className="flex items-center gap-3 text-sm">
            <Link href={`/mockup-studio/${productId}`} className="text-teal hover:underline">
              Mockup stüdyosu
            </Link>
            <Link href={`/listings/${productId}`} className="text-teal hover:underline">
              İlan
            </Link>
            <Link href="/pinterest" className="text-teal hover:underline">
              ← Pinterest
            </Link>
          </div>
        }
      />

      {figure ? (
        <Notice tone="amber" title="Bu ürün için Pinterest paketi yok">
          Pinterest içerik paketi şimdilik duvar kâğıdı ürünleri içindir (pin görseli onaylı oda mockup&apos;ından gelir).
        </Notice>
      ) : (
        <>
          <div className="mb-6 grid gap-4 text-sm md:grid-cols-3">
            <Notice tone={pc.images.length ? "green" : "amber"} title={`Onaylı görsel: ${pc.images.length} (2:3: ${pc.images.filter((m) => m.format === "PORTRAIT_2_3").length})`}>
              {pc.images.length === 0
                ? "Pin oluşturmak için Mockup stüdyosu'da güncel tasarım sürümünün bir mockup'ını onaylayın."
                : pc.images.some((m) => m.format === "PORTRAIT_2_3")
                  ? "2:3 dikey Pinterest mockup'ı var."
                  : "2:3 dikey mockup yok: Mockup stüdyosu'da “2:3 dikey Pinterest” formatında ayrı render önerilir (4:3 kırpılmaz)."}
            </Notice>
            <Notice tone={pc.approvedListing ? "green" : "amber"} title={pc.approvedListing ? `Onaylı ilan v${pc.approvedListing.version}` : "Onaylı ilan yok"}>
              {pc.approvedListing ? "Pin anahtar ifadeleri onaylı ilanın tag'lerinden de beslenir." : "Pinler brief'ten üretilir; ilan onaylanınca tag'ler de kullanılır."}
            </Notice>
            <Notice tone={pc.listing?.etsyListingId ? "green" : "amber"} title={pc.listing?.etsyListingId ? `Etsy ilanı: ${pc.listing.etsyListingId}` : "Etsy ilan bağlantısı yok"}>
              <p className="mb-2">{pc.listing?.etsyListingId ? "Pin hedefi bu ilan." : pc.baseUrl ? "Hedef şimdilik mağaza sayfası. İlanı Etsy'ye yükledikten sonra bağlantısını girin." : "Etsy mağaza adı da yok; hedef bağlantı oluşturulamaz."}</p>
              <ActionForm action={saveEtsyLinkAction.bind(null, productId)} submitLabel="Kaydet" className="flex flex-wrap items-end gap-2" resetOnSuccess={false} variant="secondary">
                <Input name="etsyListing" aria-label="Etsy ilan bağlantısı" defaultValue={pc.listing?.etsyListingId ? `https://www.etsy.com/listing/${pc.listing.etsyListingId}` : ""} placeholder="https://www.etsy.com/listing/…" className="min-w-0 flex-1" />
              </ActionForm>
            </Notice>
          </div>

          <div className="mb-6">
            <IntegrationStatus keys={["pinterest", "make"]}>Pinterest API bağlı değil: yayını siz yaparsınız (elle veya Make.com senaryosuyla) ve pin bağlantısını girerek teyit edersiniz.</IntegrationStatus>
          </div>

          <Card className="mb-6">
            <CardHeader title="İçerik paketi oluştur" description="Kural tabanlı ABD İngilizcesi metin. Her içerik türü ayrı açı ve ayrı UTM taşır; aynı içerik tekrar oluşturulmaz." />
            <ActionForm action={generatePinsAction.bind(null, productId)} submitLabel="Pin taslaklarını oluştur" className="grid gap-4 p-5" resetOnSuccess={false}>
              <fieldset className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
                <legend className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">İçerik türleri</legend>
                {PIN_CONTENT_TYPES.map((t) => (
                  <label key={t} className="flex items-center gap-1.5">
                    <input type="checkbox" name="types" value={t} defaultChecked={t === "PRODUCT_SHOWCASE" || t === "ROOM_INSPIRATION" || t === "COLOR_PALETTE"} />
                    {PIN_CONTENT_TYPE_LABELS[t]}
                  </label>
                ))}
              </fieldset>
              <Field label="Sezon (yalnızca sezonluk içerik için, EN)" htmlFor="g-season" hint="ör. fall, holiday, spring">
                <Input id="g-season" name="season" maxLength={40} className="max-w-xs" />
              </Field>
            </ActionForm>
          </Card>

          {pins.length === 0 ? (
            <Card>
              <EmptyState title="Henüz pin yok">İçerik türlerini seçip taslak oluşturun.</EmptyState>
            </Card>
          ) : (
            <ol className="space-y-6" data-testid="pin-list">
              {pins.map((p) => {
                const image = img(p.mockupAssetId);
                const report = "issues" in p.validationReport ? p.validationReport : null;
                const own = metrics.filter((m) => m.contentId === p.id);
                const perf = summarizePinMetrics(own);
                const stage = pipelineStage(p, own.length > 0);
                const slots = canTransition(p.status, "SCHEDULE") && p.approvedAt ? suggestScheduleSlots(p, pc.pins, nowIso, 3) : [];
                const slotWarn = p.scheduledFor ? checkSchedule(p, p.scheduledFor, pc.pins).filter((i) => i.level === "warn") : [];
                return (
                  <li key={p.id} id={`pin-${p.id}`} data-pin-type={p.contentType} data-pin-status={p.status}>
                    <Card>
                      <CardHeader
                        title={
                          <span className="flex flex-wrap items-center gap-2">
                            {PIN_CONTENT_TYPE_LABELS[p.contentType]} <PinStatusBadge status={p.status} />
                          </span>
                        }
                        description={
                          <span className="flex flex-wrap gap-1 text-xs">
                            {PIPELINE_LABELS.map((l, k) => (
                              <span key={l} className={k <= stage ? "text-teal" : "text-muted"}>
                                {k > 0 && "→ "}
                                {l}
                              </span>
                            ))}
                          </span>
                        }
                        action={
                          canTransition(p.status, "ARCHIVE") && (
                            <ActionForm action={archivePinAction.bind(null, p.id)} submitLabel="Arşivle" className="flex items-center gap-2" variant="secondary">
                              {null}
                            </ActionForm>
                          )
                        }
                      />
                      <div className="grid gap-6 p-5 lg:grid-cols-12">
                        <div className="space-y-2 lg:col-span-3">
                          <div className="flex aspect-[2/3] items-center justify-center overflow-hidden rounded border border-line bg-ivory">
                            {/* eslint-disable-next-line @next/next/no-img-element -- yetkili rotadan mockup */}
                            {image ? <img src={`/api/mockups/${image.id}`} alt={p.altText ?? p.title} className="h-full w-full object-cover" loading="lazy" /> : <span className="px-3 text-center text-xs text-muted">Görsel seçilmedi</span>}
                          </div>
                          {image && (
                            <p className="text-xs text-muted">
                              {MOCKUP_ROLE_LABELS[image.role]} · {MOCKUP_FORMATS[image.format]?.label ?? image.format}
                              {image.aiRoom ? " · AI oda" : ""}
                            </p>
                          )}
                          {image && image.status === "APPROVED" && (
                            <a className="text-xs text-teal hover:underline" href={`/api/mockups/${image.id}?download=1`}>
                              Görseli indir
                            </a>
                          )}
                        </div>

                        <div className="lg:col-span-5">
                          {canTransition(p.status, "EDIT") ? (
                            <ActionForm action={savePinAction.bind(null, p.id)} submitLabel={p.status === "DRAFT" ? "Kaydet" : "Kaydet (onay kaldırılır)"} className="grid gap-3" resetOnSuccess={false} variant="secondary">
                              <Field label={`Başlık (${[...p.title].length}/${PIN_LIMITS.title})`} htmlFor={`t-${p.id}`}>
                                <Input id={`t-${p.id}`} name="title" defaultValue={p.title} maxLength={PIN_LIMITS.title} />
                              </Field>
                              <Field label={`Açıklama (${[...p.description].length}/${PIN_LIMITS.descriptionTarget} hedef, en fazla ${PIN_LIMITS.description})`} htmlFor={`d-${p.id}`}>
                                <Textarea id={`d-${p.id}`} name="description" rows={5} defaultValue={p.description} maxLength={PIN_LIMITS.description} />
                              </Field>
                              <Field label="Anahtar ifadeler (virgülle)" htmlFor={`k-${p.id}`}>
                                <Input id={`k-${p.id}`} name="keywords" defaultValue={p.keywords.join(", ")} />
                              </Field>
                              <Field label="Alt text" htmlFor={`a-${p.id}`}>
                                <Textarea id={`a-${p.id}`} name="altText" rows={2} defaultValue={p.altText ?? ""} maxLength={PIN_LIMITS.altText} />
                              </Field>
                              <div className="grid grid-cols-2 gap-3">
                                <Field label="Pano" htmlFor={`b-${p.id}`}>
                                  <Select id={`b-${p.id}`} name="boardId" defaultValue={p.boardId ?? ""}>
                                    <option value="">— Kayıtlı pano değil —</option>
                                    {pc.boards.map((b) => (
                                      <option key={b.id} value={b.id}>
                                        {b.name}
                                      </option>
                                    ))}
                                  </Select>
                                </Field>
                                <Field label="Pano adı (kayıtlı değilse)" htmlFor={`bn-${p.id}`}>
                                  <Input id={`bn-${p.id}`} name="board" defaultValue={p.boardId ? "" : (p.board ?? "")} maxLength={100} />
                                </Field>
                              </div>
                              <Field label="Görsel" htmlFor={`i-${p.id}`}>
                                <Select id={`i-${p.id}`} name="mockupAssetId" defaultValue={p.mockupAssetId ?? ""}>
                                  {pc.images.map((m) => (
                                    <option key={m.id} value={m.id}>
                                      {MOCKUP_ROLE_LABELS[m.role]} · {MOCKUP_FORMATS[m.format]?.label ?? m.format} · {new Date(m.createdAt).toLocaleDateString("tr-TR")}
                                    </option>
                                  ))}
                                </Select>
                              </Field>
                              <Field label="Not (panel içi)" htmlFor={`n-${p.id}`}>
                                <Input id={`n-${p.id}`} name="notes" defaultValue={p.notes ?? ""} />
                              </Field>
                            </ActionForm>
                          ) : (
                            <div className="space-y-2 text-sm">
                              <p className="font-medium">{p.title}</p>
                              <p className="text-muted">{p.description}</p>
                              <p className="text-xs text-muted">Pano: {p.board ?? "—"}</p>
                              <p className="text-xs text-muted">Alt text: {p.altText ?? "—"}</p>
                            </div>
                          )}
                          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                            <CopyButton text={`${p.title}\n\n${p.description}\n\n${p.destinationUrl ?? ""}`} label="Metni kopyala" />
                            {p.destinationUrl && <CopyButton text={p.destinationUrl} label="Bağlantıyı kopyala" />}
                          </div>
                          <p className="mt-2 break-all text-xs text-muted" data-testid="pin-url">
                            Hedef: {p.destinationUrl ?? "—"}
                          </p>
                        </div>

                        <div className="space-y-4 text-sm lg:col-span-4">
                          <div className="rounded-md border border-line p-3" data-testid="pin-report">
                            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">
                              Doğrulama {report && (report.valid ? <Badge tone="green">Geçti</Badge> : <Badge tone="burgundy">Hata var</Badge>)}
                            </p>
                            {report && report.issues.length === 0 && <p className="text-xs">Sorun bulunmadı.</p>}
                            <ul className="space-y-0.5 text-xs">
                              {report?.issues.map((i, k) => (
                                <li key={k} className={i.level === "error" ? "text-burgundy" : i.level === "warn" ? "text-[#7a5300]" : "text-muted"}>
                                  {i.level === "error" ? "✕" : "!"} {i.message}
                                </li>
                              ))}
                            </ul>
                            {canTransition(p.status, "APPROVE") && (
                              <div className="mt-2">
                                <ActionForm action={approvePinAction.bind(null, p.id)} submitLabel="İçeriği onayla" className="flex flex-wrap items-center gap-2" resetOnSuccess={false}>
                                  {null}
                                </ActionForm>
                              </div>
                            )}
                          </div>

                          {p.lastError && (
                            <Notice tone="burgundy" title="Gönderim hatası">
                              {p.lastError}
                            </Notice>
                          )}

                          {p.approvedAt && canTransition(p.status, "SCHEDULE") && (
                            <div className="rounded-md border border-line p-3">
                              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">Zamanla (ABD Doğu saati)</p>
                              {slots.length > 0 && (
                                <p className="mb-2 text-xs text-muted">
                                  Öneri (kural tabanlı varsayım, metrik biriktikçe gözden geçirin): {slots.map((s) => fmtWhen(s)).join(" · ")}
                                </p>
                              )}
                              <ActionForm action={schedulePinAction.bind(null, p.id)} submitLabel={p.status === "SCHEDULED" ? "Yeniden zamanla" : "Zamanla"} className="flex flex-wrap items-end gap-2" resetOnSuccess={false}>
                                <Input type="datetime-local" name="at" aria-label="Zaman (ET)" defaultValue={slots[0] ? etInputValue(slots[0]) : ""} required />
                              </ActionForm>
                            </div>
                          )}

                          {p.status === "SCHEDULED" && (
                            <div className="space-y-2 rounded-md border border-line p-3">
                              <p className="text-xs">
                                Planlı: <span className="font-medium">{fmtWhen(p.scheduledFor)}</span>
                                {p.handoffAt && <span className="block text-muted">Make.com&apos;a gönderildi: {fmtWhen(p.handoffAt)}</span>}
                              </p>
                              {slotWarn.map((w) => (
                                <p key={w.message} className="text-xs text-[#7a5300]">
                                  ! {w.message}
                                </p>
                              ))}
                              <div className="flex flex-wrap items-center gap-2">
                                {make.ok ? (
                                  <ActionForm action={handoffToMakeAction.bind(null, p.id)} submitLabel={p.handoffAt ? "Make'e tekrar gönder" : "Make.com'a gönder"} className="flex items-center gap-2" resetOnSuccess={false}>
                                    {null}
                                  </ActionForm>
                                ) : (
                                  <span className="text-xs text-muted">
                                    Make.com: <Badge>Anahtar girilmedi</Badge> — görseli indirip elle paylaşın.
                                  </span>
                                )}
                                <ActionForm action={unschedulePinAction.bind(null, p.id)} submitLabel="Zamanlamayı kaldır" className="flex items-center gap-2" variant="secondary" resetOnSuccess={false}>
                                  {null}
                                </ActionForm>
                              </div>
                            </div>
                          )}

                          {canTransition(p.status, "MARK_PUBLISHED") && (
                            <div className="rounded-md border border-line p-3">
                              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">Yayını teyit et</p>
                              <ActionForm action={markPublishedAction.bind(null, p.id)} submitLabel="Yayınlandı olarak işaretle" className="grid gap-2" resetOnSuccess={false} variant="secondary">
                                <Input name="pinUrl" aria-label="Pin bağlantısı" placeholder="https://www.pinterest.com/pin/…" required />
                                <Input type="datetime-local" name="publishedAt" aria-label="Yayın zamanı (ET, boşsa şimdi)" />
                              </ActionForm>
                            </div>
                          )}

                          {p.status === "PUBLISHED" && (
                            <div className="space-y-2 rounded-md border border-line p-3">
                              <p className="text-xs">
                                Yayın: {fmtWhen(p.publishedAt)} · {p.publishMethod === "MAKE_WEBHOOK" ? "Make.com" : "Elle"}
                                {p.externalPinUrl && (
                                  <a className="ml-1 text-teal hover:underline" href={p.externalPinUrl} target="_blank" rel="noreferrer">
                                    Pin
                                  </a>
                                )}
                              </p>
                              <dl className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs" data-testid="pin-metrics">
                                <dt className="text-muted">Gösterim</dt>
                                <dd>{perf.impressions ?? <span className="text-muted">Veri yok</span>}</dd>
                                <dt className="text-muted">Kaydetme</dt>
                                <dd>{perf.saves ?? <span className="text-muted">Veri yok</span>}</dd>
                                <dt className="text-muted">Dış tıklama</dt>
                                <dd>{perf.outboundClicks ?? <span className="text-muted">Veri yok</span>}</dd>
                                <dt className="text-muted">Dış tık. oranı</dt>
                                <dd>{fmtPct(perf.outboundCtr)}</dd>
                              </dl>
                              <ActionForm action={addPinMetricAction.bind(null, p.id)} submitLabel="Performans ekle" className="grid grid-cols-2 gap-2" variant="secondary">
                                <Input type="date" name="periodStart" aria-label="Başlangıç" required />
                                <Input type="date" name="periodEnd" aria-label="Bitiş" required />
                                <Input name="impressions" inputMode="numeric" placeholder="Gösterim" aria-label="Gösterim" />
                                <Input name="saves" inputMode="numeric" placeholder="Kaydetme" aria-label="Kaydetme" />
                                <Input name="pinClicks" inputMode="numeric" placeholder="Pin tıklaması" aria-label="Pin tıklaması" />
                                <Input name="outboundClicks" inputMode="numeric" placeholder="Dış tıklama" aria-label="Dış tıklama" />
                              </ActionForm>
                            </div>
                          )}
                        </div>
                      </div>
                    </Card>
                  </li>
                );
              })}
            </ol>
          )}
          {archived > 0 && <p className="mt-4 text-xs text-muted">{archived} arşivlenmiş pin gizlendi.</p>}
        </>
      )}
    </div>
  );
}
