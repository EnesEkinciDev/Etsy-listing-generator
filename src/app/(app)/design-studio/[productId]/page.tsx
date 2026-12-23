import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  approveForPrintAction,
  generatePromptAction,
  newDesignVersionAction,
  runPrintQcAction,
  saveBriefAction,
  setDesignStatusAction,
  visualReviewAction,
} from "@/app/actions/design";
import { uploadArtworkAction } from "@/app/actions/products";
import { QcBadge, StatusBadge } from "@/components/badges";
import { BriefFields } from "@/components/design/brief-fields";
import { CopyButton } from "@/components/design/copy-button";
import { ArtworkUploadForm } from "@/components/products/detail-forms";
import { IntegrationStatus } from "@/components/research/shared";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Button, Card, CardHeader, EmptyState, Field, Notice, PageHeader, Textarea } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { briefFromProduct, isMuralType, validateBrief } from "@/lib/domain/prompt-engine";
import { DESIGN_STATUS_LABELS, type QcResult } from "@/lib/domain/research";
import { PRODUCT_TYPE_LABELS } from "@/lib/domain/types";
import { latestQcRun, latestVisualReview } from "@/lib/services/qc-runs";

export const metadata = { title: "Tasarım stüdyosu" };

const CHECK_LABELS: Record<string, string> = {
  PIXEL_DIMENSIONS: "Piksel boyutu",
  ASPECT_RATIO: "Oran (fiziksel ölçüye göre)",
  EFFECTIVE_DPI: "Etkin DPI",
  PHYSICAL_SIZE: "Fiziksel ölçü",
  COLOR_PROFILE: "Renk profili",
  TRANSPARENCY: "Saydamlık",
  SEAM_HORIZONTAL: "Yatay birleşim (sol ↔ sağ)",
  SEAM_VERTICAL: "Dikey birleşim (üst ↔ alt)",
  SEAM_CORNER: "Köşe kesişimi",
  VISUAL_REVIEW_REQUIRED: "Görsel kontrol gerekli",
  VISUAL_REVIEW: "Görsel kontrol",
};

function detailText(r: QcResult) {
  const d = r.details;
  switch (r.checkName) {
    case "PIXEL_DIMENSIONS":
      return `${d.widthPx} × ${d.heightPx} px · ${d.format}`;
    case "ASPECT_RATIO":
      return `Görsel ${d.imageRatio} · hedef ${d.targetRatio} (${d.target}, ${d.targetSource}${d.targetVerified ? "" : ", doğrulanmadı"})`;
    case "EFFECTIVE_DPI":
      return `${d.effectiveDpi} DPI · minimum ${d.minimumDpi} (${d.minimumDpiSource}) · gereken ${d.requiredPx} px`;
    case "COLOR_PROFILE":
      return `${String(d.colorSpace).toUpperCase()} · ICC ${d.iccEmbedded ? "var" : "yok"} · gereksinim: ${d.requirement}`;
    case "SEAM_HORIZONTAL":
    case "SEAM_VERTICAL":
    case "SEAM_CORNER":
      return `kenar farkı ${d.edgeDiff} / iç fark ${d.baselineDiff} → oran ${d.ratio} (${d.repeatType})`;
    default:
      return String(d.note ?? "");
  }
}

function Verdict({ r }: { r: QcResult }) {
  if (r.passed === true) return <Badge tone="green">Geçti</Badge>;
  if (r.passed === false) return <Badge tone="burgundy">{r.severity === "SEVERE" ? "Kritik" : "Kaldı"}</Badge>;
  return <Badge tone="amber">Kontrol et</Badge>;
}

export default async function DesignProductPage({ params }: PageProps<"/design-studio/[productId]">) {
  const { productId } = await params;
  const repo = await getRepository();
  const product = await repo.getProduct(productId);
  if (!product) notFound();
  if (product.productType === "GENERAL") redirect(`/products/${productId}`);
  const [versions, artwork, competitors] = await Promise.all([
    repo.list("designVersions", { where: { productId } }),
    repo.listArtwork(productId),
    repo.list("competitors"),
  ]);
  const current = versions.find((v) => v.version === product.designVersion) ?? null;
  const brief = current?.brief ?? briefFromProduct(product);
  const issues = validateBrief(brief, competitors.map((c) => c.shopName));
  const mural = isMuralType(product.productType);
  const assumptions = (current?.layoutSpec.promptAssumptions as string[] | undefined) ?? [];
  const qc = await Promise.all(artwork.map(async (a) => ({ a, run: await latestQcRun(repo, a.id), review: await latestVisualReview(repo, a.id) })));

  return (
    <div className="max-w-7xl">
      <PageHeader
        title={product.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono">{product.sku}</span> · {PRODUCT_TYPE_LABELS[product.productType]} · Design v{product.designVersion}
            <StatusBadge status={product.status} />
            <QcBadge status={product.qcStatus} />
            {current && <Badge>{DESIGN_STATUS_LABELS[current.status]}</Badge>}
          </span>
        }
        action={
          <div className="flex items-center gap-3 text-sm">
            <Link href={`/products/${productId}`} className="text-teal hover:underline">
              Ürün kartı
            </Link>
            <Link href="/design-studio" className="text-teal hover:underline">
              ← Tasarım stüdyosu
            </Link>
          </div>
        }
      />

      <div className="grid gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <CardHeader
            title={`Product Brief — v${product.designVersion}`}
            description={`${mural ? "Mural: tam duvar, tekrarsız, esnetme yok." : "Seamless: yatay + dikey kesintisiz tekrar; tekrar ölçüsü ürüne özel."} Alanları İngilizce yazın — prompt İngilizce üretilir.`}
          />
          <div className="p-5">
            <ActionForm action={saveBriefAction.bind(null, productId)} submitLabel="Brief'i kaydet" resetOnSuccess={false}>
              <BriefFields b={brief} />
            </ActionForm>
          </div>
        </Card>

        <div className="space-y-6 xl:col-span-2">
          <Card>
            <CardHeader title="Tasarım promptu" description="Kural tabanlı motor (yapay zekâ çağırmaz). Aynı brief → aynı prompt." />
            <div className="space-y-3 p-5 text-sm">
              {issues.length > 0 && (
                <ul className="space-y-1 text-xs">
                  {issues.map((i) => (
                    <li key={i.message} className={i.severity === "error" ? "text-burgundy" : "text-[#7a5300]"}>
                      {i.severity === "error" ? "✕" : "!"} {i.message}
                    </li>
                  ))}
                </ul>
              )}
              <ActionForm action={generatePromptAction.bind(null, productId)} submitLabel={current?.prompt ? "Prompt'u yeniden oluştur" : "Prompt oluştur"} className="grid gap-3" resetOnSuccess={false}>
                {null}
              </ActionForm>
              {current?.prompt ? (
                <div className="space-y-3" data-testid="design-prompt">
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <p className="text-xs font-medium uppercase tracking-wide text-muted">Prompt (EN)</p>
                      <CopyButton text={current.prompt} />
                    </div>
                    <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-md border border-line bg-ivory p-3 font-mono text-xs">{current.prompt}</pre>
                  </div>
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <p className="text-xs font-medium uppercase tracking-wide text-muted">Negative prompt</p>
                      <CopyButton text={current.negativePrompt ?? ""} />
                    </div>
                    <pre className="whitespace-pre-wrap rounded-md border border-line bg-ivory p-3 font-mono text-xs">{current.negativePrompt}</pre>
                  </div>
                  {assumptions.length > 0 && (
                    <Notice title="Prompt'taki varsayımlar">
                      <ul className="list-disc pl-4">
                        {assumptions.map((a) => (
                          <li key={a}>{a}</li>
                        ))}
                      </ul>
                    </Notice>
                  )}
                </div>
              ) : (
                <p className="text-xs text-muted">Henüz prompt yok.</p>
              )}
              <IntegrationStatus keys={["imageProvider"]}>
                Sağlayıcı bağlanana kadar sistem görsel üretmez. Prompt&apos;la ürettiğiniz görseli aşağıdan ORIGINAL olarak yükleyin. AI çıktısı baskıya hazır kabul
                edilmez.
              </IntegrationStatus>
            </div>
          </Card>

          <Card>
            <CardHeader title="Tasarım versiyonları" />
            <ul className="divide-y divide-line text-sm">
              {versions.length === 0 && <li className="px-5 py-3 text-muted">Henüz kayıtlı versiyon yok (brief kaydedince v{product.designVersion} oluşur).</li>}
              {versions.map((v) => {
                const files = artwork.filter((a) => a.designVersion === v.version).length;
                return (
                  <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5">
                    <span>
                      v{v.version} <Badge tone={v.status === "APPROVED" ? "green" : v.status === "REJECTED" ? "burgundy" : "neutral"}>{DESIGN_STATUS_LABELS[v.status]}</Badge>{" "}
                      <span className="text-xs text-muted">{files} dosya</span>
                    </span>
                    {v.version === product.designVersion && v.status !== "APPROVED" && v.status !== "REJECTED" && (
                      <span className="flex gap-1">
                        {files > 0 && (
                          <form action={setDesignStatusAction.bind(null, productId, v.id, "APPROVED")}>
                            <Button variant="secondary" className="text-xs">
                              Tasarımı onayla
                            </Button>
                          </form>
                        )}
                        <form action={setDesignStatusAction.bind(null, productId, v.id, "REJECTED")}>
                          <Button variant="ghost" className="text-xs text-burgundy">
                            Reddet
                          </Button>
                        </form>
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="border-t border-line px-5 py-3">
              <form action={newDesignVersionAction.bind(null, productId)}>
                <Button variant="secondary" className="text-xs">
                  Yeni versiyon başlat (v{product.designVersion + 1}, brief kopyalanır)
                </Button>
              </form>
            </div>
          </Card>
        </div>
      </div>

      <Card className="mt-6">
        <CardHeader
          title="Artwork ve baskı kalite kontrolü"
          description="ORIGINAL dosyalar değiştirilemez. QC yalnızca okur; önizlemeler anında üretilir ve saklanmaz. Piksel seam skoru tek başına yeterli değildir — görsel kontrol zorunlu."
        />
        <div className="border-b border-line p-5">
          <ArtworkUploadForm action={uploadArtworkAction.bind(null, productId)} />
          <p className="mt-2 text-xs text-muted">Vercel üzerinde tek istekte ~4.5 MB sınırı vardır; daha büyük dosyalar için doğrudan depolama yüklemesi sonraki adımda eklenecek.</p>
        </div>
        {qc.length === 0 ? (
          <EmptyState title="Henüz artwork yok" />
        ) : (
          <div className="divide-y divide-line">
            {qc.map(({ a, run, review }) => {
              const reviewed = review && review.details.reviewOfRun === run[0]?.details.runId ? review : null;
              return (
                <div key={a.id} className="grid gap-5 p-5 lg:grid-cols-5" data-artwork={a.fileName}>
                  <div className="space-y-2 lg:col-span-2">
                    <div className="flex items-center gap-2 text-sm">
                      <Badge tone={a.stage === "PRINT_APPROVED" ? "green" : a.stage === "ORIGINAL" ? "gold" : "neutral"}>{a.stage}</Badge>
                      <span className="truncate font-medium">{a.fileName}</span>
                      <span className="text-xs text-muted">v{a.designVersion}</span>
                    </div>
                    <p className="font-mono text-xs text-muted" title={a.sha256}>
                      {a.widthPx} × {a.heightPx} px · SHA-256 {a.sha256.slice(0, 16)}…
                    </p>
                    {!mural ? (
                      <div className="grid grid-cols-2 gap-2">
                        <figure>
                          {/* eslint-disable-next-line @next/next/no-img-element -- yetkili rota, anında üretilen önizleme */}
                          <img src={`/api/artwork/${a.id}/repeat?n=2`} alt="2×2 tekrar önizlemesi" className="w-full rounded border border-line" loading="lazy" />
                          <figcaption className="text-center text-xs text-muted">2×2</figcaption>
                        </figure>
                        <figure>
                          {/* eslint-disable-next-line @next/next/no-img-element -- yetkili rota, anında üretilen önizleme */}
                          <img src={`/api/artwork/${a.id}/repeat?n=3`} alt="3×3 tekrar önizlemesi" className="w-full rounded border border-line" loading="lazy" />
                          <figcaption className="text-center text-xs text-muted">3×3</figcaption>
                        </figure>
                      </div>
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element -- yetkili API rotasından gelen orijinal dosya
                      <img src={`/api/artwork/${a.id}`} alt="Mural önizleme" className="w-full rounded border border-line" loading="lazy" />
                    )}
                  </div>
                  <div className="space-y-3 lg:col-span-3">
                    {a.stage !== "PRINT_APPROVED" && (
                      <ActionForm action={runPrintQcAction.bind(null, productId, a.id)} submitLabel={run.length ? "Otomatik QC'yi yeniden çalıştır" : "Otomatik QC çalıştır"} className="flex flex-wrap items-center gap-3" variant="secondary" resetOnSuccess={false}>
                        {null}
                      </ActionForm>
                    )}
                    {run.length > 0 && (
                      <table className="w-full text-xs" data-testid="qc-results">
                        <tbody className="divide-y divide-line">
                          {run.map((r) => (
                            <tr key={r.id} data-check={r.checkName}>
                              <td className="py-1.5 pr-2 font-medium">{CHECK_LABELS[r.checkName] ?? r.checkName}</td>
                              <td className="py-1.5 pr-2">
                                <Verdict r={r} />
                                {r.score !== null && <span className="ml-1 text-muted">{r.score}/100</span>}
                              </td>
                              <td className="py-1.5 text-muted">{detailText(r)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                    {run.length > 0 && a.stage !== "PRINT_APPROVED" && (
                      <div className="rounded-md border border-line p-3">
                        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">
                          Görsel kontrol {reviewed && (reviewed.passed ? <Badge tone="green">Onaylandı</Badge> : <Badge tone="burgundy">Reddedildi</Badge>)}
                        </p>
                        {reviewed?.details.note ? <p className="mb-2 text-xs">Not: {String(reviewed.details.note)}</p> : null}
                        <ActionForm action={visualReviewAction.bind(null, productId, a.id)} submitLabel="Görsel kontrolü kaydet" className="grid gap-2" variant="secondary">
                          <p className="text-xs text-muted">2×2 ve 3×3 önizlemede birleşim çizgisi, yazı/filigran, bozuk motif, sıkıştırma artefaktı ve bulanık detay var mı?</p>
                          <div className="flex gap-4 text-sm">
                            <label className="flex items-center gap-1.5">
                              <input type="radio" name="decision" value="pass" required /> Sorun yok
                            </label>
                            <label className="flex items-center gap-1.5">
                              <input type="radio" name="decision" value="fail" /> Sorun var
                            </label>
                          </div>
                          <Field label="Not" htmlFor={`note-${a.id}`}>
                            <Textarea id={`note-${a.id}`} name="note" rows={2} />
                          </Field>
                        </ActionForm>
                      </div>
                    )}
                    {a.stage !== "PRINT_APPROVED" && run.length > 0 && (
                      <ActionForm action={approveForPrintAction.bind(null, productId, a.id)} submitLabel="Baskıya onayla (PRINT_APPROVED)" className="flex flex-wrap items-center gap-3" resetOnSuccess={false}>
                        {null}
                      </ActionForm>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
