"use server";
import { requireAnyModule } from "@/lib/auth/access";
/**
 * Mockup stüdyosu Server Action'ları (Faz 4, spec §15–17).
 * - Oda şablonu: boş oda görseli + duvar geometrisi + maskeler.
 * - Render: orijinal desen dosyası DEĞİŞTİRİLMEDEN örneklenir; çıktı kaynak
 *   SHA-256 ve şablon anlık görüntüsüyle birlikte kaydedilir.
 * - Kritik QC sorunu olan mockup QC_FAILED (taslak) kalır ve indirilemez.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import sharp from "sharp";
import { audit, getRepository, getStorage } from "@/lib/data";
import type { Repository } from "@/lib/data/repository";
import type { PatternMapping, Pt, Quad } from "@/lib/domain/mockup";
import type { MockupParams, MockupTemplate, TemplateSnapshot } from "@/lib/domain/mockup-records";
import { isMuralType } from "@/lib/domain/prompt-engine";
import { LIFECYCLE_STATUSES, type LifecycleStatus, type Product } from "@/lib/domain/types";
import { firstIssue, formObject } from "@/lib/forms";
import { geometrySchema, mockupParamsSchema, mockupReviewSchema, templateMetaSchema } from "@/lib/mockup-schemas";
import { outputGeometry, renderMockup, RENDERER_VERSION } from "@/lib/services/mockup-render";
import type { ActionState } from "./products";

const ROOM_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const ROOM_MAX_BYTES = 40 * 1024 * 1024;

const studioPaths = (productId?: string) => {
  revalidatePath("/mockup-studio");
  if (productId) {
    revalidatePath(`/mockup-studio/${productId}`);
    revalidatePath(`/products/${productId}`);
  }
};

export async function createTemplateAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("mockup-studio");
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Boş oda görseli seçin." };
  if (!ROOM_MIME.has(file.type)) return { error: "Yalnızca JPEG, PNG veya WEBP yüklenebilir." };
  if (file.size > ROOM_MAX_BYTES) return { error: "Oda görseli 40 MB sınırını aşıyor." };
  const p = templateMetaSchema.safeParse(formObject(fd));
  if (!p.success) return { error: firstIssue(p.error) };

  let normalized: Buffer;
  let width = 0;
  let height = 0;
  try {
    // Oda görseli (desen değil) yönü düzeltilmiş sRGB JPEG olarak saklanır; editör ve render aynı pikselleri görür
    const out = await sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 400_000_000 })
      .rotate()
      .toColourspace("srgb")
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 95, chromaSubsampling: "4:4:4" })
      .toBuffer({ resolveWithObject: true });
    normalized = out.data;
    width = out.info.width;
    height = out.info.height;
  } catch {
    return { error: "Görsel okunamadı; dosya bozuk olabilir." };
  }
  if (width < 800 || height < 600) return { error: `Oda görseli çok küçük (${width}×${height}); en az 800×600 px gerekli.` };

  const repo = await getRepository();
  const stored = await (await getStorage("mockups")).put("rooms", file.name.replace(/\.\w+$/, ".jpg"), normalized, "image/jpeg");
  const [t] = await repo.insert("mockupTemplates", [
    {
      ...p.data,
      roomImagePath: stored.storagePath,
      roomImageSha256: stored.sha256,
      roomWidthPx: width,
      roomHeightPx: height,
      roomImageIsAiGenerated: p.data.roomSource === "AI_GENERATED",
      wallQuad: null,
      wallPolygon: null,
      occlusionPolygons: [],
      stylingTags: [],
    },
  ]);
  await audit("mockup.template.create", "mockup_template", t.id, { scene: t.scene, roomSource: t.roomSource, sha256: stored.sha256, widthPx: width, heightPx: height });
  studioPaths();
  redirect(`/mockup-studio/templates/${t.id}`);
}

export async function saveTemplateAction(templateId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("mockup-studio");
  const repo = await getRepository();
  const t = await repo.get("mockupTemplates", templateId);
  if (!t) return { error: "Şablon bulunamadı." };
  const meta = templateMetaSchema.safeParse(formObject(fd));
  if (!meta.success) return { error: firstIssue(meta.error) };
  let raw: unknown;
  try {
    raw = JSON.parse(String(fd.get("geometry") ?? "null"));
  } catch {
    return { error: "Geometri verisi okunamadı." };
  }
  const patch: Partial<MockupTemplate> = { ...meta.data, roomImageIsAiGenerated: meta.data.roomSource === "AI_GENERATED" };
  if (raw && typeof raw === "object" && (raw as { wallQuad?: unknown }).wallQuad) {
    const g = geometrySchema(t.roomWidthPx ?? 0, t.roomHeightPx ?? 0).safeParse(raw);
    if (!g.success) return { error: firstIssue(g.error) };
    patch.wallQuad = g.data.wallQuad as Quad;
    patch.wallPolygon = (g.data.wallPolygon as Pt[] | null) ?? null;
    patch.occlusionPolygons = g.data.occlusionPolygons as Pt[][];
  }
  await repo.update("mockupTemplates", templateId, patch);
  await audit("mockup.template.update", "mockup_template", templateId, {
    hasQuad: Boolean(patch.wallQuad ?? t.wallQuad),
    occluders: (patch.occlusionPolygons ?? t.occlusionPolygons).length,
    wall: [meta.data.wallWidthIn, meta.data.wallHeightIn],
    approximate: meta.data.wallDimsApproximate,
  });
  studioPaths();
  revalidatePath(`/mockup-studio/templates/${templateId}`);
  return { ok: "Şablon kaydedildi." };
}

export async function deleteTemplateAction(templateId: string) {
  await requireAnyModule("mockup-studio");
  const repo = await getRepository();
  if (!(await repo.get("mockupTemplates", templateId))) return;
  // Oda dosyası silinmez (depoda silme yok); geçmiş mockup'lar şablon anlık görüntüsünü korur
  await repo.remove("mockupTemplates", templateId);
  await audit("mockup.template.delete", "mockup_template", templateId);
  studioPaths();
  redirect("/mockup-studio");
}

const idx = (s: LifecycleStatus) => LIFECYCLE_STATUSES.indexOf(s);

async function resolveMapping(repo: Repository, product: Product, params: { scale: number; offsetXIn: number; offsetYIn: number; muralSizeId: string | null }) {
  const scaleNotes: string[] = [];
  if (isMuralType(product.productType)) {
    let muralWidthIn: number | null = null;
    let muralHeightIn: number | null = null;
    if (params.muralSizeId) {
      const size = (await repo.listSizes()).find((s) => s.id === params.muralSizeId);
      if (!size || size.kind !== "MURAL" || !size.heightIn) throw new Error("Seçilen mural ölçüsü bulunamadı.");
      muralWidthIn = size.widthIn;
      muralHeightIn = size.heightIn;
      if (size.verification !== "VERIFIED") scaleNotes.push(`Mural ölçüsü (${size.label}) doğrulanmadı.`);
    }
    const mapping: PatternMapping = { kind: "MURAL", muralWidthIn, muralHeightIn, scale: params.scale, offsetXIn: params.offsetXIn, offsetYIn: params.offsetYIn };
    return { mapping, scaleNotes };
  }
  let rw = product.repeatWidthIn;
  let rh = product.repeatHeightIn;
  if (!rw || !rh) {
    const brand = await repo.getBrandSettings();
    rw = brand.workingTargets.masterRepeatWidthIn;
    rh = brand.workingTargets.masterRepeatHeightIn;
    scaleNotes.push(`Ürüne özel tekrar ölçüsü yok; marka çalışma hedefi (${rw} × ${rh} in, doğrulanmamış) kullanıldı.`);
  }
  const mapping: PatternMapping = {
    kind: "TILE",
    repeatWidthIn: rw,
    repeatHeightIn: rh,
    repeatType: product.repeatType === "NONE" ? "STRAIGHT" : product.repeatType,
    scale: params.scale,
    offsetXIn: params.offsetXIn,
    offsetYIn: params.offsetYIn,
  };
  return { mapping, scaleNotes };
}

export async function renderMockupAction(productId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("mockup-studio");
  let raw: unknown;
  try {
    raw = JSON.parse(String(fd.get("params") ?? "{}"));
  } catch {
    return { error: "Parametreler okunamadı." };
  }
  const p = mockupParamsSchema.safeParse(raw);
  if (!p.success) return { error: firstIssue(p.error) };
  const repo = await getRepository();
  const [product, template, asset] = await Promise.all([repo.getProduct(productId), repo.get("mockupTemplates", p.data.templateId), repo.getArtwork(p.data.assetId)]);
  if (!product) return { error: "Ürün bulunamadı." };
  if (product.productType === "GENERAL") return { error: "Oda mockup'ı yalnızca duvar kâğıdı ürünleri içindir." };
  if (product.productType === "SAMPLE") return { error: "Numune ürünleri için oda mockup'ı üretilmez." };
  if (!template) return { error: "Oda şablonu bulunamadı." };
  if (!asset || asset.productId !== productId) return { error: "Kaynak desen bu ürüne ait değil." };
  if (asset.stage === "ARCHIVED") return { error: "Arşivlenmiş dosya mockup'ta kullanılamaz." };
  if (!template.wallQuad || !template.roomImagePath) return { error: "Şablonun duvar köşeleri tanımlı değil; önce şablon editöründe köşeleri belirleyin." };
  if (!template.wallWidthIn || !template.wallHeightIn) return { error: "Şablonda duvar genişliği/yüksekliği yok; fiziksel ölçek hesaplanamaz." };

  const params: MockupParams = {
    role: p.data.role,
    format: p.data.format,
    scale: p.data.scale,
    offsetXIn: p.data.offsetXIn,
    offsetYIn: p.data.offsetYIn,
    lightingIntensity: p.data.lightingIntensity,
    crop: p.data.crop,
    muralWidthIn: null,
    muralHeightIn: null,
    muralSizeId: p.data.muralSizeId,
  };
  const snapshot: TemplateSnapshot = {
    templateId: template.id,
    roomImageSha256: template.roomImageSha256,
    roomSource: template.roomSource,
    wallQuad: template.wallQuad,
    wallPolygon: template.wallPolygon,
    occlusionPolygons: template.occlusionPolygons,
    wallWidthIn: template.wallWidthIn,
    wallHeightIn: template.wallHeightIn,
    wallDimsApproximate: template.wallDimsApproximate,
  };

  let mappingInfo;
  try {
    mappingInfo = await resolveMapping(repo, product, params);
  } catch (e) {
    return { error: (e as Error).message };
  }
  if (mappingInfo.mapping.kind === "MURAL") {
    params.muralWidthIn = mappingInfo.mapping.muralWidthIn;
    params.muralHeightIn = mappingInfo.mapping.muralHeightIn;
  }
  const outputQuad = outputGeometry(snapshot, template.roomWidthPx ?? 0, template.roomHeightPx ?? 0, params).quad;
  const [job] = await repo.insert("mockupJobs", [
    {
      productId,
      templateId: template.id,
      sourceAssetId: asset.id,
      sourceSha256: asset.sha256,
      params: { ...params, template: snapshot, renderer: RENDERER_VERSION, outputQuad, mapping: { ...mappingInfo.mapping } },
      status: "RUNNING",
      error: null,
      attempts: 1,
      finishedAt: null,
    },
  ]);

  try {
    const [room, pattern] = await Promise.all([(await getStorage("mockups")).get(template.roomImagePath), (await getStorage()).get(asset.storagePath)]);
    const res = await renderMockup({ room, pattern, template: snapshot, mapping: mappingInfo.mapping, params, aiRoom: template.roomImageIsAiGenerated, scaleNotes: mappingInfo.scaleNotes });
    const stored = await (await getStorage("mockups")).put(
      `${productId}/v${asset.designVersion}/mockups`,
      `${product.sku}_${params.role}_${params.format}.jpg`,
      res.jpeg,
      "image/jpeg",
    );
    const [m] = await repo.insert("mockupAssets", [
      {
        mockupJobId: job.id,
        productId,
        templateId: template.id,
        designVersion: asset.designVersion,
        role: params.role,
        format: params.format,
        storagePath: stored.storagePath,
        sha256: stored.sha256,
        bytes: stored.bytes,
        widthPx: res.width,
        heightPx: res.height,
        sourceSha256: asset.sha256,
        status: res.severe ? "QC_FAILED" : "COMPOSITED",
        approximateScale: res.approximateScale,
        aiRoom: template.roomImageIsAiGenerated,
        qcSummary: { severe: res.severe, warn: res.warn, checks: res.checks.length, fidelityMeanDiff: res.fidelityMeanDiff, wallCoveragePct: res.wallCoveragePct },
      },
    ]);
    const checkedAt = new Date().toISOString();
    await repo.insert(
      "qcResults",
      res.checks.map((c) => ({ ...c, productId, artworkAssetId: asset.id, mockupAssetId: m.id, checkedAt, details: { ...c.details, jobId: job.id, sourceSha256: asset.sha256 } })),
    );
    await repo.update("mockupJobs", job.id, { status: "SUCCEEDED", finishedAt: checkedAt });
    if (idx(product.status) >= idx("DESIGN_APPROVED") && idx(product.status) < idx("MOCKUP_PENDING")) await repo.updateProduct(productId, { status: "MOCKUP_PENDING" });
    await audit("mockup.render", "mockup_asset", m.id, { productId, jobId: job.id, templateId: template.id, sourceSha256: asset.sha256, role: params.role, format: params.format, severe: res.severe, approximateScale: res.approximateScale });
    studioPaths(productId);
    return res.severe
      ? { error: `Mockup oluşturuldu ama ${res.severe} kritik QC sorunu var; taslak (QC_FAILED) olarak işaretlendi ve indirilemez.`, details: res.checks.filter((c) => c.passed === false && c.severity === "SEVERE").map((c) => c.checkName) }
      : { ok: `Mockup oluşturuldu (${res.width}×${res.height}). ${res.warn} uyarı; görsel kontrol bekleniyor.` };
  } catch (e) {
    await repo.update("mockupJobs", job.id, { status: "FAILED", error: (e as Error).message.slice(0, 500), finishedAt: new Date().toISOString() });
    await audit("mockup.render_failed", "mockup_job", job.id, { productId, error: (e as Error).message.slice(0, 200) });
    studioPaths(productId);
    return { error: `Mockup üretilemedi: ${(e as Error).message}` };
  }
}

export async function reviewMockupAction(productId: string, mockupId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("mockup-studio");
  const p = mockupReviewSchema.safeParse(formObject(fd));
  if (!p.success) return { error: firstIssue(p.error) };
  const repo = await getRepository();
  const [m, product] = await Promise.all([repo.get("mockupAssets", mockupId), repo.getProduct(productId)]);
  if (!m || m.productId !== productId || !product) return { error: "Mockup bulunamadı." };
  if (m.status === "ARCHIVED") return { error: "Arşivlenmiş mockup kontrol edilemez." };
  const pass = p.data.decision === "pass";
  if (pass && m.status === "QC_FAILED") return { error: "Kritik otomatik QC sorunu olan mockup onaylanamaz; parametreleri düzeltip yeniden üretin." };
  if (pass && !m.sourceSha256) return { error: "Kaynak hash kaydı olmayan mockup onaylanamaz." };
  await repo.insert("qcResults", [
    {
      productId,
      artworkAssetId: null,
      mockupAssetId: mockupId,
      checkType: "MOCKUP",
      checkName: "VISUAL_REVIEW",
      passed: pass,
      severity: pass ? "INFO" : "SEVERE",
      score: null,
      details: { note: p.data.note, checklist: { lighting: p.data.lighting, realism: p.data.realism, motif: p.data.motif, occlusion: p.data.occlusion, square: p.data.square } },
      checkedAt: new Date().toISOString(),
    },
  ]);
  await repo.update("mockupAssets", mockupId, { status: pass ? "APPROVED" : "DRAFT" });
  if (pass && idx(product.status) >= idx("DESIGN_APPROVED") && idx(product.status) < idx("MOCKUP_APPROVED")) await repo.updateProduct(productId, { status: "MOCKUP_APPROVED" });
  await audit("mockup.visual_review", "mockup_asset", mockupId, { productId, decision: p.data.decision });
  studioPaths(productId);
  return { ok: pass ? "Mockup onaylandı." : "Mockup reddedildi; taslak olarak kaldı." };
}

export async function archiveMockupAction(productId: string, mockupId: string) {
  await requireAnyModule("mockup-studio");
  const repo = await getRepository();
  const m = await repo.get("mockupAssets", mockupId);
  if (!m || m.productId !== productId) return;
  await repo.update("mockupAssets", mockupId, { status: "ARCHIVED" });
  await audit("mockup.archive", "mockup_asset", mockupId, { productId });
  studioPaths(productId);
}
