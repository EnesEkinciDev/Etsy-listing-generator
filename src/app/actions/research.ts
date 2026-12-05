"use server";
import { requireAnyModule } from "@/lib/auth/access";
/**
 * Pazar istihbaratı Server Action'ları (Faz 2). Kazıma (scraping) yoktur:
 * veriler manuel girilir veya kullanıcının yetkili olduğu araçlardan
 * (eRank, Alura, EverBee, Etsy Shop Stats, Pinterest Trends…) dışa aktarılan
 * CSV'lerle içe aktarılır. CSV içe aktarma hepsi-ya-da-hiçbiri çalışır.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit, getRepository } from "@/lib/data";
import type { NewEntity } from "@/lib/data/entities";
import type { Repository } from "@/lib/data/repository";
import type { DataOrigin } from "@/lib/domain/types";
import { firstIssue, formObject } from "@/lib/forms";
import {
  competitorSchema,
  competitorSnapshotCsvSchema,
  dataSourceSchema,
  evidenceSchema,
  keywordMetricCsvSchema,
  keywordMetricSchema,
  keywordSchema,
  listingSchema,
  parseCsvRows,
  pinterestSchema,
  snapshotSchema,
} from "@/lib/research-schemas";
import type { ActionState } from "./products";

const MAX_CSV_BYTES = 10 * 1024 * 1024;

async function csvText(fd: FormData) {
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) throw new Error("CSV dosyası seçin.");
  if (file.size > MAX_CSV_BYTES) throw new Error("CSV 10 MB sınırını aşıyor.");
  return file.text();
}

const optId = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" && v ? v : null;
};

async function wrap(fn: () => Promise<ActionState>): Promise<ActionState> {
  try {
    return await fn();
  } catch (e) {
    return { error: (e as Error).message };
  }
}

function done(msg: string, ...paths: string[]): ActionState {
  for (const p of ["/intelligence", ...paths]) revalidatePath(p);
  return { ok: msg };
}

async function validDataSource(repo: Repository, id: string | null) {
  if (!id) return null;
  if (!(await repo.get("dataSources", id))) throw new Error("Seçilen veri kaynağı bulunamadı.");
  return id;
}

// ───────────────────────────── Veri kaynakları ─────────────────────────────

export async function createDataSourceAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("intelligence");
  const p = dataSourceSchema.safeParse(formObject(fd));
  if (!p.success) return { error: firstIssue(p.error) };
  return wrap(async () => {
    const repo = await getRepository();
    const v = p.data;
    const [row] = await repo.insert("dataSources", [
      { name: v.name, kind: v.kind, accessTermsUrl: v.accessTermsUrl, termsVerifiedAt: v.termsVerified ? new Date().toISOString() : null, notes: v.notes },
    ]);
    await audit("data_source.create", "data_source", row.id, { name: row.name, kind: row.kind });
    return done("Veri kaynağı eklendi.");
  });
}

export async function deleteDataSourceAction(id: string) {
  await requireAnyModule("intelligence");
  const repo = await getRepository();
  await repo.remove("dataSources", id);
  await audit("data_source.delete", "data_source", id);
  revalidatePath("/intelligence");
}

// ───────────────────────────── Pazar kanıtı ─────────────────────────────

export async function addEvidenceAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("intelligence");
  const p = evidenceSchema.safeParse(formObject(fd));
  if (!p.success) return { error: firstIssue(p.error) };
  return wrap(async () => {
    const repo = await getRepository();
    const dataSourceId = await validDataSource(repo, optId(fd, "dataSourceId"));
    const [row] = await repo.insert("marketResearch", [{ ...p.data, dataSourceId, origin: "REAL" }]);
    await audit("evidence.create", "market_research", row.id, { metric: row.metricName, isEstimate: row.isEstimate });
    return done("Kanıt kaydedildi.", "/intelligence/evidence");
  });
}

export async function importEvidenceCsvAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("intelligence");
  return wrap(async () => {
    const { rows, errors } = parseCsvRows(await csvText(fd), evidenceSchema);
    if (errors.length) return { error: `${errors.length} satır hatalı; hiçbir satır içe aktarılmadı.`, details: errors.slice(0, 10) };
    const repo = await getRepository();
    const dataSourceId = await validDataSource(repo, optId(fd, "dataSourceId"));
    const inserted = await repo.insert(
      "marketResearch",
      rows.map((r) => ({ ...r, dataSourceId, origin: "IMPORTED" as DataOrigin })),
    );
    await audit("import.evidence", "market_research", null, { rows: inserted.length, dataSourceId });
    return done(`${inserted.length} kanıt satırı içe aktarıldı.`, "/intelligence/evidence");
  });
}

export async function deleteEvidenceAction(id: string) {
  await requireAnyModule("intelligence");
  const repo = await getRepository();
  await repo.remove("marketResearch", id);
  await audit("evidence.delete", "market_research", id);
  revalidatePath("/intelligence/evidence");
}

// ───────────────────────────── Anahtar kelimeler ─────────────────────────────

async function findOrCreateKeyword(repo: Repository, k: NewEntity<"keywords">) {
  const existing = await repo.list("keywords", { where: { phrase: k.phrase, market: k.market } });
  if (existing[0]) {
    const e = existing[0];
    // Mevcut sınıflandırmanın üzerine yazma; yalnızca boş alanları doldur
    const patch = {
      cluster: e.cluster ?? k.cluster,
      intent: e.intent ?? k.intent,
      kind: e.kind ?? k.kind,
    };
    if (patch.cluster !== e.cluster || patch.intent !== e.intent || patch.kind !== e.kind) return repo.update("keywords", e.id, patch);
    return e;
  }
  return (await repo.insert("keywords", [k]))[0];
}

export async function addKeywordAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("intelligence");
  const p = keywordSchema.safeParse(formObject(fd));
  if (!p.success) return { error: firstIssue(p.error) };
  return wrap(async () => {
    const repo = await getRepository();
    const existing = await repo.list("keywords", { where: { phrase: p.data.phrase, market: p.data.market } });
    if (existing.length) return { error: "Bu anahtar kelime bu pazarda zaten kayıtlı." };
    const [row] = await repo.insert("keywords", [p.data]);
    await audit("keyword.create", "keyword", row.id, { phrase: row.phrase });
    return done("Anahtar kelime eklendi.", "/intelligence/keywords");
  });
}

export async function updateKeywordAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("intelligence");
  const p = keywordSchema.safeParse(formObject(fd));
  if (!p.success) return { error: firstIssue(p.error) };
  return wrap(async () => {
    const repo = await getRepository();
    await repo.update("keywords", id, p.data);
    await audit("keyword.update", "keyword", id, { phrase: p.data.phrase });
    return done("Kaydedildi.", "/intelligence/keywords");
  });
}

export async function deleteKeywordAction(id: string) {
  await requireAnyModule("intelligence");
  const repo = await getRepository();
  await repo.remove("keywords", id);
  await audit("keyword.delete", "keyword", id);
  revalidatePath("/intelligence/keywords");
}

export async function addKeywordMetricAction(keywordId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("intelligence");
  const p = keywordMetricSchema.safeParse(formObject(fd));
  if (!p.success) return { error: firstIssue(p.error) };
  return wrap(async () => {
    const repo = await getRepository();
    if (!(await repo.get("keywords", keywordId))) return { error: "Anahtar kelime bulunamadı." };
    const dataSourceId = await validDataSource(repo, optId(fd, "dataSourceId"));
    const [row] = await repo.insert("keywordMetrics", [{ ...p.data, keywordId, dataSourceId }]);
    await audit("keyword_metric.create", "keyword_metric", row.id, { keywordId, provider: row.provider, metric: row.metricName });
    return done("Metrik eklendi.", "/intelligence/keywords");
  });
}

export async function importKeywordMetricsCsvAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("intelligence");
  return wrap(async () => {
    const { rows, errors } = parseCsvRows(await csvText(fd), keywordMetricCsvSchema);
    if (errors.length) return { error: `${errors.length} satır hatalı; hiçbir satır içe aktarılmadı.`, details: errors.slice(0, 10) };
    const repo = await getRepository();
    const dataSourceId = await validDataSource(repo, optId(fd, "dataSourceId"));
    const ids = new Map<string, string>();
    for (const r of rows) {
      const key = `${r.phrase}|${r.market}`;
      if (!ids.has(key)) ids.set(key, (await findOrCreateKeyword(repo, { phrase: r.phrase, market: r.market, cluster: r.cluster, intent: r.intent, kind: r.kind })).id);
    }
    const inserted = await repo.insert(
      "keywordMetrics",
      rows.map((r) => ({
        keywordId: ids.get(`${r.phrase}|${r.market}`)!,
        dataSourceId,
        provider: r.provider,
        metricName: r.metricName,
        metricValue: r.metricValue,
        metricDefinition: r.metricDefinition,
        isEstimate: r.isEstimate,
        confidence: r.confidence,
        collectedAt: r.collectedAt,
        sourceUrl: r.sourceUrl,
      })),
    );
    await audit("import.keyword_metrics", "keyword_metric", null, { rows: inserted.length, keywords: ids.size, dataSourceId });
    return done(`${inserted.length} metrik, ${ids.size} anahtar kelime için içe aktarıldı.`, "/intelligence/keywords");
  });
}

// ───────────────────────────── Rakipler ─────────────────────────────

export async function addCompetitorAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("intelligence");
  const p = competitorSchema.safeParse(formObject(fd));
  if (!p.success) return { error: firstIssue(p.error) };
  return wrap(async () => {
    const repo = await getRepository();
    const [row] = await repo.insert("competitors", [{ ...p.data, origin: "REAL" }]);
    await audit("competitor.create", "competitor", row.id, { shop: row.shopName, segment: row.segment });
    return done("Rakip eklendi.", "/intelligence/competitors");
  });
}

export async function updateCompetitorAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("intelligence");
  const p = competitorSchema.safeParse(formObject(fd));
  if (!p.success) return { error: firstIssue(p.error) };
  return wrap(async () => {
    const repo = await getRepository();
    await repo.update("competitors", id, p.data);
    await audit("competitor.update", "competitor", id, { segment: p.data.segment });
    return done("Kaydedildi.", "/intelligence/competitors", `/intelligence/competitors/${id}`);
  });
}

export async function deleteCompetitorAction(id: string) {
  await requireAnyModule("intelligence");
  const repo = await getRepository();
  await repo.remove("competitors", id);
  await audit("competitor.delete", "competitor", id);
  revalidatePath("/intelligence/competitors");
  redirect("/intelligence/competitors");
}

export async function addListingAction(competitorId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("intelligence");
  const p = listingSchema.safeParse(formObject(fd));
  if (!p.success) return { error: firstIssue(p.error) };
  if (!p.data.etsyListingId && !p.data.listingUrl && !p.data.title) return { error: "Listing ID, URL veya başlıktan en az biri gerekli." };
  return wrap(async () => {
    const repo = await getRepository();
    if (!(await repo.get("competitors", competitorId))) return { error: "Rakip bulunamadı." };
    const [row] = await repo.insert("competitorListings", [{ ...p.data, competitorId, origin: "REAL" }]);
    await audit("competitor_listing.create", "competitor_listing", row.id, { competitorId, etsyListingId: row.etsyListingId });
    return done("Rakip ilan eklendi.", `/intelligence/competitors/${competitorId}`);
  });
}

export async function deleteListingAction(competitorId: string, id: string) {
  await requireAnyModule("intelligence");
  const repo = await getRepository();
  await repo.remove("competitorListings", id);
  await audit("competitor_listing.delete", "competitor_listing", id, { competitorId });
  revalidatePath(`/intelligence/competitors/${competitorId}`);
}

export async function addSnapshotAction(competitorId: string, listingId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("intelligence");
  const p = snapshotSchema.safeParse(formObject(fd));
  if (!p.success) return { error: firstIssue(p.error) };
  return wrap(async () => {
    const repo = await getRepository();
    if (!(await repo.get("competitorListings", listingId))) return { error: "İlan bulunamadı." };
    const dataSourceId = await validDataSource(repo, optId(fd, "dataSourceId"));
    const [row] = await repo.insert("competitorSnapshots", [{ ...p.data, competitorListingId: listingId, dataSourceId }]);
    await audit("competitor_snapshot.create", "competitor_snapshot", row.id, { listingId });
    return done("Gözlem kaydedildi.", `/intelligence/competitors/${competitorId}`);
  });
}

/**
 * Bestseller araştırma CSV'si: her satır = mağaza + ilan + o tarihteki gözlem.
 * Mağaza ve ilan yoksa oluşturulur; gözlem her zaman yeni satırdır (zaman serisi).
 */
export async function importCompetitorCsvAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("intelligence");
  return wrap(async () => {
    const { rows, errors } = parseCsvRows(await csvText(fd), competitorSnapshotCsvSchema);
    if (errors.length) return { error: `${errors.length} satır hatalı; hiçbir satır içe aktarılmadı.`, details: errors.slice(0, 10) };
    const missingId = rows.findIndex((r) => !r.etsyListingId);
    if (missingId >= 0) return { error: `Satır ${missingId + 2}: etsy_listing_id gerekli (zaman serisi ilanı bu ID ile eşleştirir). Hiçbir satır içe aktarılmadı.` };
    const repo = await getRepository();
    const dataSourceId = await validDataSource(repo, optId(fd, "dataSourceId"));
    const competitors = new Map((await repo.list("competitors")).map((c) => [c.shopName.toLowerCase(), c]));
    const listings = new Map((await repo.list("competitorListings")).filter((l) => l.etsyListingId).map((l) => [l.etsyListingId!, l]));
    let newShops = 0;
    let newListings = 0;
    const snaps: NewEntity<"competitorSnapshots">[] = [];
    for (const r of rows) {
      let c = competitors.get(r.shopName.toLowerCase());
      if (!c) {
        c = (await repo.insert("competitors", [{ shopName: r.shopName, shopUrl: null, segment: r.segment, isBenchmark: false, notes: null, origin: "IMPORTED" }]))[0];
        competitors.set(c.shopName.toLowerCase(), c);
        newShops++;
      }
      let l = listings.get(r.etsyListingId!);
      if (!l) {
        l = (
          await repo.insert("competitorListings", [
            {
              competitorId: c.id,
              etsyListingId: r.etsyListingId,
              listingUrl: r.listingUrl,
              title: r.title,
              category: r.category,
              listingCreatedAt: r.listingCreatedAt,
              designStyle: r.designStyle,
              mainMotif: r.mainMotif,
              targetRoom: r.targetRoom,
              mockupStyle: r.mockupStyle,
              dominantColors: r.dominantColors,
              materialOptions: r.materialOptions,
              sizeOptions: r.sizeOptions,
              seoKeywordClusters: r.seoKeywordClusters,
              origin: "IMPORTED",
            },
          ])
        )[0];
        listings.set(r.etsyListingId!, l);
        newListings++;
      }
      snaps.push({
        competitorListingId: l.id,
        observedAt: r.observedAt,
        dataSourceId,
        bestsellerBadge: r.bestsellerBadge,
        reviewCount: r.reviewCount,
        favoriteCount: r.favoriteCount,
        rating: r.rating,
        estimatedSales: r.estimatedSales,
        estimatedRevenue: r.estimatedRevenue,
        estimatesProvider: r.estimatesProvider,
        samplePrice: r.samplePrice,
        fullSizePrice: r.fullSizePrice,
        regularPrice: r.regularPrice,
        discountedPrice: r.discountedPrice,
        shippingPrice: r.shippingPrice,
        currency: r.currency,
        imageUrls: r.imageUrls,
      });
    }
    const inserted = await repo.insert("competitorSnapshots", snaps);
    await audit("import.competitor_snapshots", "competitor_snapshot", null, { rows: inserted.length, newShops, newListings, dataSourceId });
    return done(`${inserted.length} gözlem içe aktarıldı (${newShops} yeni mağaza, ${newListings} yeni ilan).`, "/intelligence/competitors");
  });
}

// ───────────────────────────── Pinterest ─────────────────────────────

export async function addPinterestTrendAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("intelligence");
  const p = pinterestSchema.safeParse(formObject(fd));
  if (!p.success) return { error: firstIssue(p.error) };
  return wrap(async () => {
    const repo = await getRepository();
    const [row] = await repo.insert("pinterestTrends", [{ ...p.data, origin: "REAL" }]);
    await audit("pinterest_trend.create", "pinterest_trend", row.id, { term: row.term });
    return done("Pinterest trendi kaydedildi.", "/intelligence/pinterest");
  });
}

export async function importPinterestCsvAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("intelligence");
  return wrap(async () => {
    const { rows, errors } = parseCsvRows(await csvText(fd), pinterestSchema);
    if (errors.length) return { error: `${errors.length} satır hatalı; hiçbir satır içe aktarılmadı.`, details: errors.slice(0, 10) };
    const repo = await getRepository();
    const inserted = await repo.insert(
      "pinterestTrends",
      rows.map((r) => ({ ...r, origin: "IMPORTED" as DataOrigin })),
    );
    await audit("import.pinterest_trends", "pinterest_trend", null, { rows: inserted.length });
    return done(`${inserted.length} Pinterest trend satırı içe aktarıldı.`, "/intelligence/pinterest");
  });
}

export async function deletePinterestTrendAction(id: string) {
  await requireAnyModule("intelligence");
  const repo = await getRepository();
  await repo.remove("pinterestTrends", id);
  await audit("pinterest_trend.delete", "pinterest_trend", id);
  revalidatePath("/intelligence/pinterest");
}
