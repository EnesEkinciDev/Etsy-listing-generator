import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { archiveMockupAction, renderMockupAction, reviewMockupAction } from "@/app/actions/mockups";
import { StatusBadge } from "@/components/badges";
import { ComposeEditor } from "@/components/mockup/compose-editor";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Card, CardHeader, EmptyState, Field, Notice, PageHeader, Textarea } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { MOCKUP_STATUS_LABELS, type MockupAsset } from "@/lib/domain/mockup-records";
import { MOCKUP_FORMATS, MOCKUP_ROLE_LABELS, sceneLabel, suggestScenes } from "@/lib/domain/mockup-scenes";
import { isMuralType } from "@/lib/domain/prompt-engine";
import type { QcResult } from "@/lib/domain/research";
import { PRODUCT_TYPE_LABELS } from "@/lib/domain/types";

export const metadata = { title: "Mockup" };

const CHECK_LABELS: Record<string, string> = {
  SOURCE_FIDELITY: "Kaynak sadakati (ters perspektif)",
  COLOR_CONSISTENCY: "Renk tutarlılığı",
  PATTERN_REPEAT_SCALE: "Tekrar ve fiziksel ölçek",
  MURAL_CROP_SCALE: "Mural kırpma ve ölçek",
  MURAL_COVERAGE: "Mural duvar kapsaması",
  PERSPECTIVE: "Perspektif",
  WALL_COVERAGE: "Duvarın kadrajdaki payı",
  FURNITURE_OCCLUSION: "Mobilya maskesi",
  EDGE_LEAKAGE: "Kenar taşması",
  THUMBNAIL_VISIBILITY: "Küçük önizlemede görünürlük",
  OUTPUT_RESOLUTION: "Çıktı çözünürlüğü",
  COMPRESSION: "Sıkıştırma / renk profili",
  ROOM_SOURCE_DISCLOSURE: "Oda görseli kaynağı",
  VISUAL_REVIEW_REQUIRED: "Görsel kontrol gerekli",
  VISUAL_REVIEW: "Görsel kontrol",
};

function detail(r: QcResult): string {
  const d = r.details;
  switch (r.checkName) {
    case "SOURCE_FIDELITY":
      return `ort. fark ${d.meanAbsDiff} · p95 ${d.p95Diff} · ${d.samples} nokta (eşik ≤${(d.thresholds as { pass: number }).pass} geçer, >${(d.thresholds as { severe: number }).severe} kritik)`;
    case "COLOR_CONSISTENCY":
      return `RGB kayma ${(d.meanShiftRGB as number[]).join(" / ")}`;
    case "PATTERN_REPEAT_SCALE":
    case "MURAL_CROP_SCALE":
      return [(d.reasons as string[]).join(" "), String(d.note ?? "")].filter(Boolean).join(" ");
    case "PERSPECTIVE":
      return `dikey sapma ${d.maxVerticalTiltDeg}° · yan oran ${d.sideRatio}${d.note ? ` · ${d.note}` : ""}`;
    case "WALL_COVERAGE":
      return `%${d.wallCoveragePct}${d.target ? ` · ${d.target}` : ""}`;
    case "FURNITURE_OCCLUSION":
      return `${d.occluders} maske · duvarın %${d.occludedWallPct}'i kapalı${d.note ? ` · ${d.note}` : ""}`;
    case "EDGE_LEAKAGE":
      return `düzlem dışı %${d.maskOutsidePlanePct}${d.note ? ` · ${d.note}` : ""}`;
    case "THUMBNAIL_VISIBILITY":
      return `${d.thumbnail} · kontrast ${d.wallLumaStdDev}${d.note ? ` · ${d.note}` : ""}`;
    case "OUTPUT_RESOLUTION":
      return `${d.output} · oda ×${d.roomUpscale} · desen ×${d.patternUpscale}${d.note ? ` · ${d.note}` : ""}`;
    case "COMPRESSION":
      return `JPEG q${d.quality} · ${d.colorProfile} · ${Math.round(Number(d.bytes) / 1024)} KB`;
    case "MURAL_COVERAGE":
      return `boş kalan %${d.uncoveredWallPct} · ${d.note}`;
    case "VISUAL_REVIEW_REQUIRED":
      return (d.checklist as string[]).join(", ");
    case "VISUAL_REVIEW":
      return String(d.note ?? "");
    default:
      return String(d.note ?? "");
  }
}

function Verdict({ r }: { r: QcResult }) {
  if (r.passed === true) return <Badge tone="green">Geçti</Badge>;
  if (r.passed === false) return <Badge tone="burgundy">{r.severity === "SEVERE" ? "Kritik" : "Kaldı"}</Badge>;
  return <Badge tone="amber">Kontrol et</Badge>;
}

const statusTone = (s: MockupAsset["status"]) => (s === "APPROVED" ? "green" : s === "QC_FAILED" ? "burgundy" : s === "COMPOSITED" ? "amber" : "neutral");

export default async function MockupProductPage({ params }: PageProps<"/mockup-studio/[productId]">) {
  const { productId } = await params;
  const repo = await getRepository();
  const product = await repo.getProduct(productId);
  if (!product) notFound();
  if (product.productType === "GENERAL") redirect(`/products/${productId}`);
  const [templates, artwork, sizes, brand, mockups] = await Promise.all([
    repo.list("mockupTemplates", { limit: 500 }),
    repo.listArtwork(productId),
    repo.listSizes(),
    repo.getBrandSettings(),
    repo.list("mockupAssets", { where: { productId }, limit: 200 }),
  ]);
  const visible = mockups.filter((m) => m.status !== "ARCHIVED");
  const qc = new Map(await Promise.all(visible.map(async (m) => [m.id, await repo.list("qcResults", { where: { mockupAssetId: m.id }, limit: 50 })] as const)));
  const mural = isMuralType(product.productType);
  const assets = artwork
    .filter((a) => a.stage !== "ARCHIVED")
    .sort((a, b) => Number(b.stage === "PRINT_APPROVED") - Number(a.stage === "PRINT_APPROVED") || b.designVersion - a.designVersion);
  const productSpecific = Boolean(product.repeatWidthIn && product.repeatHeightIn);
  const suggestions = suggestScenes(product);
  const sampleProduct = product.productType === "SAMPLE";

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
            <Link href={`/design-studio/${productId}`} className="text-teal hover:underline">
              Tasarım stüdyosu
            </Link>
            <Link href="/mockup-studio" className="text-teal hover:underline">
              ← Mockup stüdyosu
            </Link>
          </div>
        }
      />

      {sampleProduct ? (
        <Notice title="Numune ürünü">Numune ürünleri için oda mockup&apos;ı üretilmez; ana ürünün mockup&apos;larını kullanın.</Notice>
      ) : (
        <>
          <Card>
            <CardHeader
              title="Aşama 2 · Compositing"
              description={
                mural
                  ? "Mural: tek orijinal kompozisyon, duvar oranına esnetmesiz kırpılır; motif çoğaltılmaz, yeni alan üretilmez."
                  : "Seamless: orijinal karo birebir döşenir; fiziksel tekrar ölçüsü, motif yönü ve tekrar tipi (straight/half-drop/brick) korunur."
              }
            />
            <div className="border-b border-line px-5 py-3 text-xs" data-testid="product-scene-suggestions">
              <span className="font-medium text-muted">Bu ürün için önerilen sahneler: </span>
              {suggestions.map((s, i) => (
                <span key={s.scene}>
                  {i > 0 && " · "}
                  <Link className="text-teal hover:underline" href={`/mockup-studio?product=${productId}&scene=${s.scene}`}>
                    {sceneLabel(s.scene)}
                  </Link>
                </span>
              ))}
            </div>
            <div className="p-5">
              <ComposeEditor
                mural={mural}
                repeat={{
                  widthIn: product.repeatWidthIn ?? brand.workingTargets.masterRepeatWidthIn,
                  heightIn: product.repeatHeightIn ?? brand.workingTargets.masterRepeatHeightIn,
                  type: product.repeatType,
                  productSpecific,
                }}
                panelWidthIn={brand.workingTargets.panelWidthIn || null}
                templates={templates.map((t) => ({
                  id: t.id,
                  label: t.name ?? sceneLabel(t.scene),
                  scene: t.scene,
                  roomUrl: `/api/mockup-templates/${t.id}/room`,
                  aiRoom: t.roomImageIsAiGenerated,
                  wallQuad: t.wallQuad,
                  wallPolygon: t.wallPolygon,
                  occlusionPolygons: t.occlusionPolygons,
                  wallWidthIn: t.wallWidthIn,
                  wallHeightIn: t.wallHeightIn,
                  wallDimsApproximate: t.wallDimsApproximate,
                }))}
                assets={assets.map((a) => ({
                  id: a.id,
                  label: `${a.stage} · v${a.designVersion} · ${a.fileName}`,
                  previewUrl: `/api/artwork/${a.id}/preview?max=1600`,
                  sourceUrl: `/api/artwork/${a.id}`,
                  sha256: a.sha256,
                }))}
                muralSizes={sizes
                  .filter((s) => s.kind === "MURAL" && s.active && s.heightIn)
                  .map((s) => ({ id: s.id, label: s.label, widthIn: s.widthIn, heightIn: s.heightIn!, verified: s.verification === "VERIFIED" }))}
                action={renderMockupAction.bind(null, productId)}
              />
            </div>
          </Card>

          <Card className="mt-6">
            <CardHeader
              title="Mockup'lar ve kalite raporu"
              description="Her mockup kaynak dosyanın SHA-256'sını taşır. Kritik QC sorunu olan mockup taslak kalır ve export edilemez. AI oda görselleri gerçek kurulum fotoğrafı olarak sunulamaz."
            />
            {visible.length === 0 ? (
              <EmptyState title="Henüz mockup yok">Yukarıdan şablon ve kaynak desen seçip mockup oluşturun.</EmptyState>
            ) : (
              <div className="divide-y divide-line">
                {visible.map((m) => {
                  const rows = qc.get(m.id) ?? [];
                  const review = rows.find((r) => r.checkName === "VISUAL_REVIEW");
                  const auto = rows.filter((r) => r.checkName !== "VISUAL_REVIEW");
                  const tpl = templates.find((t) => t.id === m.templateId);
                  return (
                    <div key={m.id} className="grid gap-5 p-5 lg:grid-cols-5" data-mockup={m.role} data-status={m.status}>
                      <div className="space-y-2 lg:col-span-2">
                        <a href={`/api/mockups/${m.id}`} target="_blank" rel="noreferrer">
                          {/* eslint-disable-next-line @next/next/no-img-element -- yetkili API rotasından mockup */}
                          <img src={`/api/mockups/${m.id}`} alt={`${MOCKUP_ROLE_LABELS[m.role]} mockup`} className="w-full rounded border border-line" loading="lazy" />
                        </a>
                        <div className="flex flex-wrap items-center gap-1 text-xs">
                          <Badge tone={statusTone(m.status)}>{MOCKUP_STATUS_LABELS[m.status]}</Badge>
                          <Badge>{MOCKUP_ROLE_LABELS[m.role]}</Badge>
                          <Badge>{MOCKUP_FORMATS[m.format].label}</Badge>
                          {m.approximateScale && <Badge tone="amber">Yaklaşık ölçek</Badge>}
                          {m.aiRoom && <Badge>AI oda</Badge>}
                        </div>
                        <p className="font-mono text-xs text-muted">
                          {m.widthPx}×{m.heightPx} · kaynak SHA-256 {m.sourceSha256?.slice(0, 12)}… · v{m.designVersion}
                          {tpl ? ` · ${tpl.name ?? sceneLabel(tpl.scene)}` : " · şablon silinmiş"}
                        </p>
                        <details className="text-xs">
                          <summary className="cursor-pointer text-teal">Kaynak karşılaştırma (ters perspektif)</summary>
                          <div className="mt-2 grid grid-cols-2 gap-2">
                            <figure>
                              {/* eslint-disable-next-line @next/next/no-img-element -- anında üretilen düzleştirilmiş görüntü */}
                              <img src={`/api/mockups/${m.id}/rectified`} alt="Mockup duvarı düzleştirilmiş" className="w-full rounded border border-line" loading="lazy" />
                              <figcaption className="text-center text-muted">Mockup duvarı (düzleştirilmiş)</figcaption>
                            </figure>
                            <figure>
                              {/* eslint-disable-next-line @next/next/no-img-element -- yetkili rotadan kaynak önizleme */}
                              <img
                                src={mural ? `/api/artwork/${artwork.find((a) => a.sha256 === m.sourceSha256)?.id}/preview?max=900` : `/api/artwork/${artwork.find((a) => a.sha256 === m.sourceSha256)?.id}/repeat?n=2`}
                                alt="Kaynak desen"
                                className="w-full rounded border border-line"
                                loading="lazy"
                              />
                              <figcaption className="text-center text-muted">Kaynak {mural ? "mural" : "(2×2 tekrar)"}</figcaption>
                            </figure>
                          </div>
                        </details>
                        <div className="flex flex-wrap items-center gap-3 text-xs">
                          {m.status === "QC_FAILED" ? (
                            <span className="text-burgundy">Export engellendi (kritik QC sorunu)</span>
                          ) : (
                            <a className="text-teal hover:underline" href={`/api/mockups/${m.id}?download=1`} data-testid="mockup-download">
                              JPEG indir{m.status === "APPROVED" ? "" : " (DRAFT)"}
                            </a>
                          )}
                          <form action={archiveMockupAction.bind(null, productId, m.id)}>
                            <button className="text-muted hover:text-burgundy hover:underline">Arşivle</button>
                          </form>
                        </div>
                      </div>
                      <div className="space-y-3 lg:col-span-3">
                        <table className="w-full text-xs" data-testid="mockup-qc">
                          <tbody className="divide-y divide-line">
                            {auto.map((r) => (
                              <tr key={r.id} data-check={r.checkName}>
                                <td className="py-1.5 pr-2 font-medium">{CHECK_LABELS[r.checkName] ?? r.checkName}</td>
                                <td className="py-1.5 pr-2 whitespace-nowrap">
                                  <Verdict r={r} />
                                  {r.score !== null && <span className="ml-1 text-muted">{r.score}/100</span>}
                                </td>
                                <td className="py-1.5 text-muted">{detail(r)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {m.status !== "APPROVED" && (
                          <div className="rounded-md border border-line p-3">
                            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">
                              Görsel kontrol {review && (review.passed ? <Badge tone="green">Onaylandı</Badge> : <Badge tone="burgundy">Reddedildi</Badge>)}
                            </p>
                            {review?.details.note ? <p className="mb-2 text-xs">Not: {String(review.details.note)}</p> : null}
                            <ActionForm action={reviewMockupAction.bind(null, productId, m.id)} submitLabel="Görsel kontrolü kaydet" className="grid gap-2" variant="secondary">
                              <div className="grid gap-1 text-xs sm:grid-cols-2">
                                {(
                                  [
                                    ["lighting", "Işık ve gölge gerçekçi"],
                                    ["realism", "Oda gerçekçi (showroom değil)"],
                                    ["motif", "Motif korunmuş, bozulma yok"],
                                    ["occlusion", "Mobilya maskesi ve kenarlar doğru"],
                                    ["square", "Kare/dikey kadrajda ana motif görünür"],
                                  ] as const
                                ).map(([k, label]) => (
                                  <label key={k} className="flex items-center gap-1.5">
                                    <input type="checkbox" name={k} /> {label}
                                  </label>
                                ))}
                              </div>
                              <div className="flex gap-4 text-sm">
                                <label className="flex items-center gap-1.5">
                                  <input type="radio" name="decision" value="pass" required /> Onayla
                                </label>
                                <label className="flex items-center gap-1.5">
                                  <input type="radio" name="decision" value="fail" /> Reddet
                                </label>
                              </div>
                              <Field label="Not" htmlFor={`mnote-${m.id}`}>
                                <Textarea id={`mnote-${m.id}`} name="note" rows={2} />
                              </Field>
                            </ActionForm>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
          {mockups.length > visible.length && <p className="mt-2 text-xs text-muted">{mockups.length - visible.length} arşivlenmiş mockup gizlendi.</p>}
        </>
      )}
      {assets.length > 0 && !assets.some((a) => a.stage === "PRINT_APPROVED") && !sampleProduct && (
        <div className="mt-6">
          <Notice title="Baskı onayı yok">
            Mockup&apos;lar ORIGINAL dosyadan üretilebilir, ama ilan için PRINT_APPROVED dosyası olması önerilir. <Link href={`/design-studio/${productId}`} className="underline">Tasarım stüdyosu&apos;da baskı QC</Link>.
          </Notice>
        </div>
      )}
    </div>
  );
}
