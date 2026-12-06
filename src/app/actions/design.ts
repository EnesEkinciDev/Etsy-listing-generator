"use server";
import { requireAnyModule } from "@/lib/auth/access";
/**
 * Tasarım stüdyosu + Print QC Server Action'ları (Faz 3).
 * - Product Brief her Design Version için ayrı saklanır.
 * - Prompt motoru kural tabanlıdır; görsel üretim sağlayıcısı bağlı değilse
 *   sistem görsel üretmiş gibi davranmaz.
 * - Orijinal artwork asla değiştirilmez; QC yalnızca okur.
 */
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { audit, getRepository, getStorage } from "@/lib/data";
import type { Repository } from "@/lib/data/repository";
import { briefFromProduct, generateDesignPrompt, isMuralType, validateBrief } from "@/lib/domain/prompt-engine";
import type { DesignVersion, ProductBrief } from "@/lib/domain/research";
import type { Product } from "@/lib/domain/types";
import { firstIssue, formObject } from "@/lib/forms";
import { briefSchema, parsePalette } from "@/lib/research-schemas";
import { runPrintQc } from "@/lib/services/print-qc";
import { latestQcRun } from "@/lib/services/qc-runs";
import type { ActionState } from "./products";

const paths = (productId: string) => {
  revalidatePath(`/design-studio/${productId}`);
  revalidatePath("/design-studio");
  revalidatePath(`/products/${productId}`);
};

async function currentVersion(repo: Repository, product: Product): Promise<DesignVersion | null> {
  const [v] = await repo.list("designVersions", { where: { productId: product.id, version: product.designVersion }, limit: 1 });
  return v ?? null;
}

export async function saveBriefAction(productId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("design-studio");
  const repo = await getRepository();
  const product = await repo.getProduct(productId);
  if (!product) return { error: "Ürün bulunamadı." };
  // Ürün tipi brief'ten değil üründen gelir: seamless ve mural karışmaz
  const p = briefSchema.safeParse({ ...formObject(fd), productType: product.productType });
  if (!p.success) return { error: firstIssue(p.error) };
  const { palette, errors: paletteErrors } = parsePalette(p.data.palette);
  if (paletteErrors.length) return { error: "Renk paletini kontrol edin.", details: paletteErrors };
  const mural = isMuralType(product.productType);
  const existing = await currentVersion(repo, product);
  const brief: ProductBrief = {
    ...briefFromProduct(product),
    ...p.data,
    palette,
    sku: product.sku,
    designVersion: product.designVersion,
    repeatType: mural ? "NONE" : p.data.repeatType,
    repeatWidthIn: mural ? null : p.data.repeatWidthIn,
    repeatHeightIn: mural ? null : p.data.repeatHeightIn,
    sourceOpportunityId: existing?.brief.sourceOpportunityId ?? null,
  };
  const competitors = (await repo.list("competitors")).map((c) => c.shopName);
  const issues = validateBrief(brief, competitors);
  if (issues.some((i) => i.field === "repeatType" && i.severity === "error")) return { error: issues.find((i) => i.field === "repeatType")!.message };

  // Brief değişince eski prompt geçersiz olur
  if (existing)
    await repo.update(
      "designVersions",
      existing.id,
      existing.status === "PROMPT_READY" ? { brief, status: "DRAFT", prompt: null, negativePrompt: null } : { brief },
    );
  else
    await repo.insert("designVersions", [
      { productId, version: product.designVersion, brief, prompt: null, negativePrompt: null, paletteId: null, layoutSpec: {}, status: "DRAFT" },
    ]);
  // Tekrar ölçüsü ürüne özel tek kaynakta tutulur (QC ve fiyatlandırma ürün kaydını kullanır)
  if (!mural)
    await repo.updateProduct(productId, {
      repeatType: brief.repeatType,
      repeatWidthIn: brief.repeatWidthIn,
      repeatHeightIn: brief.repeatHeightIn,
      ...(brief.designStyle ? { designStyle: brief.designStyle } : {}),
      ...(brief.primaryKeyword ? { primaryKeyword: brief.primaryKeyword } : {}),
      ...(brief.targetRoom ? { targetRoom: brief.targetRoom } : {}),
    });
  await audit("design.brief.save", "product", productId, { version: product.designVersion, issues: issues.length });
  paths(productId);
  const errors = issues.filter((i) => i.severity === "error");
  return errors.length
    ? { ok: "Brief kaydedildi, ancak prompt üretmeden önce düzeltilmesi gerekenler var.", details: errors.map((i) => i.message) }
    : { ok: "Brief kaydedildi." };
}

export async function generatePromptAction(productId: string): Promise<ActionState> {
  await requireAnyModule("design-studio");
  const repo = await getRepository();
  const product = await repo.getProduct(productId);
  if (!product) return { error: "Ürün bulunamadı." };
  const version = await currentVersion(repo, product);
  if (!version) return { error: "Önce Product Brief'i kaydedin." };
  const competitors = (await repo.list("competitors")).map((c) => c.shopName);
  const errors = validateBrief(version.brief, competitors).filter((i) => i.severity === "error");
  if (errors.length) return { error: "Brief eksik veya hatalı; prompt üretilmedi.", details: errors.map((i) => i.message) };
  const out = generateDesignPrompt(version.brief);
  await repo.update("designVersions", version.id, {
    prompt: out.prompt,
    negativePrompt: out.negativePrompt,
    status: version.status === "DRAFT" ? "PROMPT_READY" : version.status,
    layoutSpec: { ...version.layoutSpec, promptAssumptions: out.assumptions, promptEngine: "rule-based-v1" },
  });
  if (product.status === "DISCOVERED" || product.status === "RESEARCHED" || product.status === "VALIDATED")
    await repo.updateProduct(productId, { status: "DESIGN_PENDING" });
  await audit("design.prompt.generate", "product", productId, { version: version.version, engine: "rule-based-v1" });
  paths(productId);
  return { ok: "İngilizce tasarım promptu oluşturuldu.", details: out.assumptions.length ? out.assumptions : undefined };
}

export async function newDesignVersionAction(productId: string) {
  await requireAnyModule("design-studio");
  const repo = await getRepository();
  const product = await repo.getProduct(productId);
  if (!product) return;
  const prev = await currentVersion(repo, product);
  const next = product.designVersion + 1;
  await repo.updateProduct(productId, { designVersion: next, qcStatus: "NOT_STARTED" });
  await repo.insert("designVersions", [
    {
      productId,
      version: next,
      brief: { ...(prev?.brief ?? briefFromProduct(product)), designVersion: next },
      prompt: null,
      negativePrompt: null,
      paletteId: null,
      layoutSpec: {},
      status: "DRAFT",
    },
  ]);
  await audit("design.version.create", "product", productId, { from: product.designVersion, to: next });
  paths(productId);
}

export async function setDesignStatusAction(productId: string, versionId: string, status: "APPROVED" | "REJECTED") {
  await requireAnyModule("design-studio");
  if (status !== "APPROVED" && status !== "REJECTED") return;
  const repo = await getRepository();
  const v = await repo.get("designVersions", versionId);
  if (!v || v.productId !== productId) return;
  if (status === "APPROVED") {
    const artwork = (await repo.listArtwork(productId)).filter((a) => a.designVersion === v.version);
    if (artwork.length === 0) throw new Error("Bu versiyon için yüklenmiş artwork yok; tasarım onaylanamaz.");
  }
  await repo.update("designVersions", versionId, { status });
  const product = await repo.getProduct(productId);
  if (status === "APPROVED" && product && product.designVersion === v.version && ["DESIGN_PENDING", "DESIGN_GENERATED"].includes(product.status))
    await repo.updateProduct(productId, { status: "DESIGN_APPROVED" });
  await audit(`design.version.${status.toLowerCase()}`, "product", productId, { version: v.version });
  paths(productId);
}

/** QC için hedef ölçü ve minimum DPI'ın kaynağını çözer; doğrulanmamışsa açıkça işaretler. */
async function resolvePrintTargets(repo: Repository, product: Product) {
  const brand = await repo.getBrandSettings();
  const mural = isMuralType(product.productType);
  const version = await currentVersion(repo, product);
  let target: { widthIn: number; heightIn: number; source: string; verified: boolean } | null = null;
  if (mural) {
    const b = version?.brief;
    if (b?.muralWidthIn && b.muralHeightIn) target = { widthIn: b.muralWidthIn, heightIn: b.muralHeightIn, source: "brief'teki mural duvar ölçüsü", verified: false };
  } else if (product.repeatWidthIn && product.repeatHeightIn) {
    target = { widthIn: product.repeatWidthIn, heightIn: product.repeatHeightIn, source: "ürüne özel tekrar ölçüsü", verified: false };
  } else {
    target = {
      widthIn: brand.workingTargets.masterRepeatWidthIn,
      heightIn: brand.workingTargets.masterRepeatHeightIn,
      source: "marka çalışma hedefi (ürüne özel ölçü yok)",
      verified: brand.workingTargets.verification === "VERIFIED",
    };
  }
  const catalog = (await repo.list("supplierCatalog")).filter((c) => c.productType === product.productType && c.minimumDpi);
  const verifiedRow = catalog.find((c) => c.verification === "VERIFIED");
  const row = verifiedRow ?? catalog[0];
  const minimumDpi = row
    ? { value: row.minimumDpi!, source: `${row.supplier} katalog${row.supplierProductId ? ` (${row.supplierProductId})` : ""}`, verified: row.verification === "VERIFIED" }
    : { value: 150, source: "VARSAYIM: 150 DPI (Printseekers gereksinimi girilmedi)", verified: false };
  return { target, minimumDpi, colorProfileRequirement: row?.colorProfileRequirement ?? null };
}

export async function runPrintQcAction(productId: string, artworkId: string): Promise<ActionState> {
  await requireAnyModule("design-studio");
  const repo = await getRepository();
  const [product, asset] = await Promise.all([repo.getProduct(productId), repo.getArtwork(artworkId)]);
  if (!product || !asset || asset.productId !== productId) return { error: "Ürün veya artwork bulunamadı." };
  try {
    const data = await (await getStorage()).get(asset.storagePath);
    const { target, minimumDpi, colorProfileRequirement } = await resolvePrintTargets(repo, product);
    const drafts = await runPrintQc({
      data,
      seamless: !isMuralType(product.productType),
      repeatType: product.repeatType,
      target,
      minimumDpi,
      colorProfileRequirement,
    });
    const runId = randomUUID();
    const checkedAt = new Date().toISOString();
    await repo.insert(
      "qcResults",
      drafts.map((d) => ({ ...d, productId, artworkAssetId: artworkId, checkedAt, details: { ...d.details, runId, sourceSha256: asset.sha256, designVersion: asset.designVersion } })),
    );
    const severe = drafts.filter((d) => d.passed === false && d.severity === "SEVERE");
    await repo.updateProduct(productId, { qcStatus: severe.length ? "FAILED" : "NEEDS_REVIEW" });
    await audit("qc.print.run", "artwork", artworkId, { productId, runId, severeFailures: severe.map((s) => s.checkName) });
    paths(productId);
    return severe.length
      ? { error: `${severe.length} kritik sorun bulundu.`, details: severe.map((s) => `${s.checkName}: ${String(s.details.note ?? "eşik karşılanmadı")}`) }
      : { ok: "Otomatik kontroller tamamlandı. Görsel kontrol bekleniyor (2×2 / 3×3 önizleme)." };
  } catch (e) {
    return { error: `QC çalıştırılamadı: ${(e as Error).message}` };
  }
}

export async function visualReviewAction(productId: string, artworkId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("design-studio");
  const decision = fd.get("decision");
  const note = String(fd.get("note") ?? "").trim().slice(0, 1000);
  if (decision !== "pass" && decision !== "fail") return { error: "Görsel kontrol sonucunu seçin." };
  if (decision === "fail" && !note) return { error: "Reddederken sorunu kısaca yazın (ör. sağ kenarda kayık motif)." };
  const repo = await getRepository();
  const asset = await repo.getArtwork(artworkId);
  if (!asset || asset.productId !== productId) return { error: "Artwork bulunamadı." };
  const run = await latestQcRun(repo, artworkId);
  if (run.length === 0) return { error: "Önce otomatik kontrolleri çalıştırın." };
  const runId = run[0].details.runId;
  await repo.insert("qcResults", [
    {
      productId,
      artworkAssetId: artworkId,
      checkType: "PRINT",
      checkName: "VISUAL_REVIEW",
      passed: decision === "pass",
      severity: decision === "pass" ? "INFO" : "SEVERE",
      score: null,
      details: { reviewOfRun: runId, note: note || null, checklist: ["seam", "text/watermark", "distorted motifs", "artifacts", "blur"] },
      checkedAt: new Date().toISOString(),
    },
  ]);
  const severe = run.some((r) => r.passed === false && r.severity === "SEVERE");
  await repo.updateProduct(productId, { qcStatus: decision === "pass" && !severe ? "PASSED" : "FAILED" });
  await audit("qc.print.visual_review", "artwork", artworkId, { productId, decision, runId });
  paths(productId);
  return { ok: decision === "pass" ? (severe ? "Görsel kontrol kaydedildi; ancak otomatik kontrollerde kritik sorun olduğu için QC başarısız." : "Görsel kontrol onaylandı.") : "Görsel kontrol: reddedildi." };
}

/**
 * PRINT_APPROVED kopyası oluşturur. Koşullar: son otomatik QC'de kritik sorun
 * yok, görsel kontrol onaylı, minimum DPI ve hedef ölçü doğrulanmış kaynaktan.
 * Orijinal dosya değişmez; onaylı kopya kaynak SHA-256'yı kaydeder.
 */
export async function approveForPrintAction(productId: string, artworkId: string): Promise<ActionState> {
  await requireAnyModule("design-studio");
  const repo = await getRepository();
  const [product, asset] = await Promise.all([repo.getProduct(productId), repo.getArtwork(artworkId)]);
  if (!product || !asset || asset.productId !== productId) return { error: "Ürün veya artwork bulunamadı." };
  if (asset.stage === "PRINT_APPROVED" || asset.stage === "ARCHIVED") return { error: "Bu dosya zaten onaylı/arşiv kopyası." };
  const run = await latestQcRun(repo, artworkId);
  const reasons: string[] = [];
  if (run.length === 0) reasons.push("Otomatik QC çalıştırılmadı.");
  for (const r of run) if (r.passed === false && r.severity === "SEVERE") reasons.push(`${r.checkName} başarısız.`);
  const dpi = run.find((r) => r.checkName === "EFFECTIVE_DPI");
  if (run.length && !dpi) reasons.push("Fiziksel ölçü yok; etkin DPI doğrulanamadı.");
  if (dpi && !dpi.details.minimumDpiVerified) reasons.push("Minimum DPI Printseekers tarafından doğrulanmadı (Baskı kataloğunda VERIFIED satır yok).");
  const aspect = run.find((r) => r.checkName === "ASPECT_RATIO");
  if (aspect && !aspect.details.targetVerified && aspect.details.targetSource === "marka çalışma hedefi (ürüne özel ölçü yok)")
    reasons.push("Ürüne özel tekrar ölçüsü yok ve çalışma hedefi doğrulanmadı.");
  const reviews = (await repo.list("qcResults", { where: { artworkAssetId: artworkId, checkName: "VISUAL_REVIEW" }, limit: 1 }))[0];
  if (!reviews || reviews.details.reviewOfRun !== run[0]?.details.runId || !reviews.passed) reasons.push("Son QC çalıştırması için onaylı görsel kontrol yok.");
  const already = (await repo.listArtwork(productId)).some((a) => a.parentAssetId === artworkId && a.stage === "PRINT_APPROVED");
  if (already) reasons.push("Bu dosyanın PRINT_APPROVED kopyası zaten var.");
  if (reasons.length) return { error: "Baskı onayı verilemez.", details: reasons };

  const storage = await getStorage();
  const data = await storage.get(asset.storagePath);
  const stored = await storage.put(`${productId}/v${asset.designVersion}/print-approved`, asset.fileName, data, asset.mimeType);
  if (stored.sha256 !== asset.sha256) return { error: "Kopya doğrulanamadı (SHA-256 uyuşmuyor)." };
  const approved = await repo.createArtwork({
    productId,
    designVersion: asset.designVersion,
    stage: "PRINT_APPROVED",
    fileName: asset.fileName,
    storagePath: stored.storagePath,
    mimeType: asset.mimeType,
    bytes: stored.bytes,
    sha256: stored.sha256,
    widthPx: asset.widthPx,
    heightPx: asset.heightPx,
    parentAssetId: asset.id,
  });
  if (product.status === "DESIGN_APPROVED" || product.status === "PRINT_QC_PENDING") await repo.updateProduct(productId, { status: "MOCKUP_PENDING" });
  await audit("artwork.print_approved", "artwork", approved.id, { productId, parent: asset.id, sha256: asset.sha256, runId: run[0].details.runId });
  paths(productId);
  return { ok: "PRINT_APPROVED kopyası oluşturuldu (kaynak SHA-256 eşleşiyor)." };
}
