"use server";
/**
 * Pinterest Marketing Studio Server Action'ları (Faz 6).
 * Akış: Ürün onaylı → İçerik oluşturuldu → İçerik onaylı → Zamanlandı → Yayınlandı → Ölçüldü.
 * Yayın kullanıcı işlemidir: Pinterest API bağlı değil; Make.com webhook'u
 * yalnızca kullanıcı tıklayınca çağrılır ve pin yine de "yayınlandı" sayılmaz.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAnyModule } from "@/lib/auth/access";
import { requireUser } from "@/lib/auth/session";
import { audit, getRepository, getStorage } from "@/lib/data";
import type { NewEntity } from "@/lib/data/entities";
import { getActiveShop } from "@/lib/data/shops";
import {
  PIN_CONTENT_TYPES,
  PIN_LIMITS,
  buildMakePayload,
  canTransition,
  checkRepetition,
  checkSchedule,
  generatePinCopy,
  parseEtsyListingId,
  parsePinId,
  pinFingerprint,
  rankBoards,
  validatePin,
  withUtm,
  zonedToUtc,
  SCHEDULE_TZ,
  type PinAction,
  type PinIssue,
  type PinterestContent,
} from "@/lib/domain/pinterest";
import { isWallpaperType } from "@/lib/domain/shops";
import { firstIssue, formObject, list, optNumber, optText, reqText } from "@/lib/forms";
import { requireIntegration } from "@/lib/integrations";
import { parseCsvRows } from "@/lib/research-schemas";
import { loadPinterestContext } from "@/lib/services/pinterest-context";
import type { ActionState } from "./products";

const paths = (productId?: string) => {
  revalidatePath("/pinterest");
  if (productId) revalidatePath(`/pinterest/${productId}`);
};
const errorsOf = (issues: PinIssue[]) => issues.filter((i) => i.level === "error").map((i) => i.message);
const FIGURE_MSG = "Pinterest içerik paketi şimdilik duvar kâğıdı ürünleri içindir (diğer ürünlerde onaylı mockup akışı yok).";

async function wrap(fn: () => Promise<ActionState>): Promise<ActionState> {
  try {
    return await fn();
  } catch (e) {
    return { error: (e as Error).message };
  }
}

async function loadPin(id: string) {
  const repo = await getRepository();
  const pin = await repo.get("pinterestContent", id);
  if (!pin) throw new Error("Pin içeriği bulunamadı.");
  const product = await repo.getProduct(pin.productId);
  if (!product) throw new Error("Ürün bulunamadı.");
  return { repo, pin, product };
}

function guard(pin: PinterestContent, action: PinAction) {
  if (!canTransition(pin.status, action)) throw new Error(`Bu işlem “${pin.status}” durumundaki pinde yapılamaz.`);
}

// ───────────────────────────── Etsy bağlantısı ─────────────────────────────

/** Etsy'ye elle yüklenen ilanın bağlantısı (API yok). Taslak pinlerin hedef bağlantısı güncellenir. */
export async function saveEtsyLinkAction(productId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("pinterest");
  return wrap(async () => {
    const raw = String(fd.get("etsyListing") ?? "").trim();
    const id = raw ? parseEtsyListingId(raw) : null;
    if (raw && !id) return { error: "Etsy ilan bağlantısı veya ilan numarası tanınmadı (ör. https://www.etsy.com/listing/1234567890/…)." };
    const repo = await getRepository();
    const product = await repo.getProduct(productId);
    if (!product) return { error: "Ürün bulunamadı." };
    let [listing] = await repo.list("etsyListings", { where: { productId }, limit: 1 });
    if (!listing) [listing] = await repo.insert("etsyListings", [{ productId, etsyListingId: id, state: "LOCAL_DRAFT", currentVersion: 0, publishedAt: null, publishedBy: null }]);
    else await repo.update("etsyListings", listing.id, { etsyListingId: id });
    // Onaylanmamış pinlerin hedefi yeni bağlantıya çekilir (onaylılar değişmez)
    const pc = await loadPinterestContext(repo, product);
    let updated = 0;
    for (const p of pc.productPins.filter((x) => x.status === "DRAFT" || x.status === "FAILED")) {
      const url = pc.baseUrl ? withUtm(pc.baseUrl, p.utm) : null;
      await repo.update("pinterestContent", p.id, { destinationUrl: url, fingerprint: pinFingerprint({ ...p, destinationUrl: url }) });
      updated++;
    }
    await audit("pinterest.etsy_link", "etsy_listing", listing.id, { productId, etsyListingId: id, draftsUpdated: updated });
    paths(productId);
    return { ok: id ? `Etsy ilanı bağlandı (${id}). ${updated} taslak pinin hedefi güncellendi.` : "Etsy ilan bağlantısı kaldırıldı; hedef mağaza sayfası." };
  });
}

// ───────────────────────────── İçerik paketi ─────────────────────────────

const generateSchema = z.object({
  types: z.preprocess((v) => (Array.isArray(v) ? v : v ? [v] : []), z.array(z.enum(PIN_CONTENT_TYPES)).min(1, "En az bir içerik türü seçin.")),
  season: optText(40),
});

export async function generatePinsAction(productId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("pinterest");
  return wrap(async () => {
    const p = generateSchema.safeParse(formObject(fd));
    if (!p.success) return { error: firstIssue(p.error) };
    const repo = await getRepository();
    const product = await repo.getProduct(productId);
    if (!product) return { error: "Ürün bulunamadı." };
    if (!isWallpaperType(product.productType)) return { error: FIGURE_MSG };
    const pc = await loadPinterestContext(repo, product);
    // "Ürün onaylı" kapısı: güncel tasarım için en az bir onaylı mockup
    if (pc.images.length === 0) return { error: "Önce Mockup stüdyosu'da bu tasarım sürümü için bir mockup onaylayın (tercihen 2:3 dikey Pinterest formatı)." };
    const created: PinterestContent[] = [];
    const skipped: string[] = [];
    const pool = [...pc.pins];
    for (const [k, type] of p.data.types.entries()) {
      const copy = generatePinCopy(pc.copyInput(p.data.season), type);
      const variant = pool.filter((x) => x.productId === productId && x.contentType === type).length + 1;
      const image = pc.images[(variant - 1 + k) % pc.images.length];
      const { utm, url } = pc.destination(type, variant);
      const board = rankBoards(pc.boards, copy)[0];
      const draft = {
        productId,
        campaignId: null,
        mockupAssetId: image.id,
        contentType: type,
        title: copy.title,
        description: copy.description,
        keywords: copy.keywords,
        board: board?.name ?? copy.boardSuggestions[0] ?? null,
        boardId: board?.id ?? null,
        altText: copy.altText,
        destinationUrl: url,
        utm,
        status: "DRAFT" as const,
        scheduledFor: null,
        publishedAt: null,
        externalPinId: null,
        externalPinUrl: null,
        designVersion: product.designVersion,
        listingVersionId: pc.approvedListing?.id ?? null,
        imageSha256: image.sha256,
        notes: copy.boardSuggestions.length ? `Pano önerileri: ${copy.boardSuggestions.join(" · ")}` : null,
        approvedAt: null,
        approvedBy: null,
        scheduledBy: null,
        publishedBy: null,
        publishMethod: null,
        handoffAt: null,
        lastError: null,
      };
      const fingerprint = pinFingerprint(draft);
      const rep = checkRepetition({ ...draft, id: "__new", fingerprint }, pool);
      if (rep.some((i) => i.level === "error")) {
        skipped.push(`${type}: ${errorsOf(rep)[0]}`);
        continue;
      }
      const report = validatePin(draft, pc.validationContext(draft));
      const issues = [...report.issues, ...rep];
      const [row] = await repo.insert("pinterestContent", [
        { ...draft, fingerprint, validationReport: { valid: !issues.some((i) => i.level === "error"), issues, checkedAt: new Date().toISOString() } } as NewEntity<"pinterestContent">,
      ]);
      created.push(row);
      pool.push(row);
    }
    await audit("pinterest.generate", "product", productId, { created: created.length, skipped: skipped.length, types: p.data.types });
    paths(productId);
    if (!created.length) return { error: "Yeni pin oluşturulmadı.", details: skipped };
    return { ok: `${created.length} pin taslağı oluşturuldu.${skipped.length ? ` ${skipped.length} tekrar nedeniyle atlandı.` : ""}`, details: skipped.length ? skipped : undefined };
  });
}

const editSchema = z.object({
  title: reqText("Başlık", PIN_LIMITS.title),
  description: reqText("Açıklama", PIN_LIMITS.description),
  altText: optText(PIN_LIMITS.altText),
  keywords: list(20),
  boardId: optText(64),
  board: optText(100),
  mockupAssetId: reqText("Görsel", 64),
  notes: optText(2000),
});

/** Düzenleme onayı geçersiz kılar: içerik yeniden taslağa döner. */
export async function savePinAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("pinterest");
  return wrap(async () => {
    const p = editSchema.safeParse(formObject(fd));
    if (!p.success) return { error: firstIssue(p.error) };
    const { repo, pin, product } = await loadPin(id);
    guard(pin, "EDIT");
    const pc = await loadPinterestContext(repo, product);
    const image = pc.ctx.mockups.find((m) => m.id === p.data.mockupAssetId);
    if (!image) return { error: "Seçilen görsel bu ürüne ait değil." };
    const boardRow = p.data.boardId ? pc.boards.find((b) => b.id === p.data.boardId) : null;
    const next = {
      ...pin,
      title: p.data.title,
      description: p.data.description,
      altText: p.data.altText,
      keywords: p.data.keywords.map((k) => k.toLowerCase()),
      boardId: boardRow?.id ?? null,
      board: boardRow?.name ?? p.data.board,
      mockupAssetId: image.id,
      imageSha256: image.sha256,
      notes: p.data.notes,
    };
    const report = validatePin(next, pc.validationContext(next));
    const rep = checkRepetition({ ...next, fingerprint: pinFingerprint(next) }, pc.pins);
    const issues = [...report.issues, ...rep];
    const valid = !issues.some((i) => i.level === "error");
    await repo.update("pinterestContent", id, {
      title: next.title,
      description: next.description,
      altText: next.altText,
      keywords: next.keywords,
      boardId: next.boardId,
      board: next.board,
      mockupAssetId: next.mockupAssetId,
      imageSha256: next.imageSha256,
      notes: next.notes,
      fingerprint: pinFingerprint(next),
      validationReport: { valid, issues, checkedAt: new Date().toISOString() },
      status: "DRAFT",
      approvedAt: null,
      approvedBy: null,
      scheduledFor: null,
      scheduledBy: null,
      handoffAt: null,
      lastError: null,
    });
    await audit("pinterest.edit", "pinterest_content", id, { productId: pin.productId, valid, wasStatus: pin.status });
    paths(pin.productId);
    const reset = pin.status === "APPROVED" || pin.status === "SCHEDULED" ? " Onay ve zamanlama kaldırıldı; yeniden onaylayın." : "";
    return valid ? { ok: `Kaydedildi.${reset}` } : { error: `Kaydedildi ama doğrulama hataları var.${reset}`, details: errorsOf(issues) };
  });
}

/** Kullanıcı onayı: güncel verilerle yeniden doğrulanır. */
export async function approvePinAction(id: string): Promise<ActionState> {
  await requireAnyModule("pinterest");
  return wrap(async () => {
    const user = await requireUser();
    const { repo, pin, product } = await loadPin(id);
    guard(pin, "APPROVE");
    const pc = await loadPinterestContext(repo, product);
    const report = validatePin(pin, pc.validationContext(pin));
    const rep = checkRepetition({ ...pin, fingerprint: pinFingerprint(pin) }, pc.pins);
    const issues = [...report.issues, ...rep];
    if (issues.some((i) => i.level === "error")) {
      await repo.update("pinterestContent", id, { validationReport: { valid: false, issues, checkedAt: new Date().toISOString() } });
      paths(pin.productId);
      return { error: "Pin onaylanamaz: doğrulama hataları var.", details: errorsOf(issues) };
    }
    await repo.update("pinterestContent", id, {
      status: "APPROVED",
      approvedAt: new Date().toISOString(),
      approvedBy: user.id,
      fingerprint: pinFingerprint(pin),
      validationReport: { valid: true, issues, checkedAt: new Date().toISOString() },
      lastError: null,
    });
    await audit("pinterest.approve", "pinterest_content", id, { productId: pin.productId });
    paths(pin.productId);
    return { ok: "İçerik onaylandı. Şimdi zamanlayabilirsiniz." };
  });
}

/** `at`: ISO (Z ile) ya da ABD Doğu saatiyle "YYYY-MM-DDTHH:mm". */
function parseAt(raw: string): string | null {
  const t = raw.trim();
  const local = t.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (local) return zonedToUtc(+local[1], +local[2], +local[3], +local[4], +local[5], SCHEDULE_TZ);
  const ms = Date.parse(t);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

export async function schedulePinAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("pinterest");
  return wrap(async () => {
    const user = await requireUser();
    const at = parseAt(String(fd.get("at") ?? ""));
    if (!at) return { error: "Geçerli bir tarih/saat girin." };
    if (Date.parse(at) < Date.now() + 5 * 60_000) return { error: "Zaman en az 5 dakika ileride olmalı." };
    const { repo, pin } = await loadPin(id);
    guard(pin, "SCHEDULE");
    if (!pin.approvedAt) return { error: "Önce içeriği onaylayın." };
    const others = await repo.list("pinterestContent", { limit: 5000 });
    const issues = checkSchedule(pin, at, others);
    if (issues.some((i) => i.level === "error")) return { error: "Bu zamana planlanamaz (tekrar kuralları).", details: errorsOf(issues) };
    await repo.update("pinterestContent", id, { status: "SCHEDULED", scheduledFor: at, scheduledBy: user.id, handoffAt: null, lastError: null });
    await audit("pinterest.schedule", "pinterest_content", id, { productId: pin.productId, at });
    paths(pin.productId);
    const warn = issues.filter((i) => i.level === "warn").map((i) => i.message);
    return { ok: "Zamanlandı. Pinterest API bağlı değil: pin kendiliğinden yayınlanmaz; Make.com'a gönderin ya da elle paylaşıp işaretleyin.", details: warn.length ? warn : undefined };
  });
}

export async function unschedulePinAction(id: string): Promise<ActionState> {
  await requireAnyModule("pinterest");
  return wrap(async () => {
    const { repo, pin } = await loadPin(id);
    guard(pin, "UNSCHEDULE");
    await repo.update("pinterestContent", id, { status: "APPROVED", scheduledFor: null, scheduledBy: null, handoffAt: null });
    await audit("pinterest.unschedule", "pinterest_content", id, { productId: pin.productId });
    paths(pin.productId);
    return { ok: "Zamanlama kaldırıldı." };
  });
}

/**
 * Kullanıcının tıklamasıyla zamanlanmış pini Make.com senaryosuna gönderir.
 * Başarılı gönderim pini "yayınlandı" yapmaz; yalnızca aktarım zamanı kaydedilir.
 */
export async function handoffToMakeAction(id: string): Promise<ActionState> {
  await requireAnyModule("pinterest");
  return wrap(async () => {
    const make = await requireIntegration("make");
    if (!make.ok) return { error: make.message };
    const { repo, pin, product } = await loadPin(id);
    guard(pin, "HANDOFF");
    if (!pin.mockupAssetId || !pin.destinationUrl || !pin.scheduledFor) return { error: "Pin görseli, hedef bağlantısı ve zamanı gerekli." };
    const image = await repo.get("mockupAssets", pin.mockupAssetId);
    if (!image || image.status !== "APPROVED") return { error: "Pin görseli onaylı mockup değil." };
    const [shop, storage] = await Promise.all([getActiveShop(), getStorage("mockups")]);
    const board = pin.boardId ? await repo.get("pinterestBoards", pin.boardId) : null;
    const data = await storage.get(image.storagePath);
    const payload = buildMakePayload({
      shop: shop.name,
      contentId: pin.id,
      sku: product.sku,
      contentType: pin.contentType,
      title: pin.title,
      description: pin.description,
      altText: pin.altText,
      link: pin.destinationUrl,
      board: pin.board,
      boardExternalId: board?.externalBoardId ?? null,
      scheduledFor: pin.scheduledFor,
      image: { filename: `${product.sku}_${pin.contentType}.jpg`, mimeType: "image/jpeg", width: image.widthPx, height: image.heightPx, sha256: image.sha256, base64: data.toString("base64") },
    });
    let res: Response;
    try {
      res = await fetch(make.values.MAKE_WEBHOOK_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: AbortSignal.timeout(20_000) });
    } catch (e) {
      const msg = `Make.com'a ulaşılamadı: ${(e as Error).message}`;
      await repo.update("pinterestContent", id, { status: "FAILED", lastError: msg });
      await audit("pinterest.handoff_failed", "pinterest_content", id, { productId: pin.productId, error: msg });
      paths(pin.productId);
      return { error: msg };
    }
    if (!res.ok) {
      const msg = `Make.com webhook'u ${res.status} döndürdü.`;
      await repo.update("pinterestContent", id, { status: "FAILED", lastError: msg });
      await audit("pinterest.handoff_failed", "pinterest_content", id, { productId: pin.productId, status: res.status });
      paths(pin.productId);
      return { error: msg };
    }
    await repo.update("pinterestContent", id, { handoffAt: new Date().toISOString(), lastError: null });
    await audit("pinterest.handoff", "pinterest_content", id, { productId: pin.productId, status: res.status });
    paths(pin.productId);
    return { ok: "Make.com senaryosuna gönderildi. Pin yayınlandığında pin bağlantısını girip “Yayınlandı” olarak işaretleyin." };
  });
}

const publishedSchema = z.object({
  pinUrl: reqText("Pin bağlantısı", 500),
  publishedAt: optText(40),
});

/** Yayın kullanıcı tarafından teyit edilir; pin bağlantısı zorunlu (performans takibi için). */
export async function markPublishedAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("pinterest");
  return wrap(async () => {
    const user = await requireUser();
    const p = publishedSchema.safeParse(formObject(fd));
    if (!p.success) return { error: firstIssue(p.error) };
    const pinId = parsePinId(p.data.pinUrl);
    if (!pinId) return { error: "Pinterest pin bağlantısı tanınmadı (ör. https://www.pinterest.com/pin/1234567890/)." };
    const at = p.data.publishedAt ? parseAt(p.data.publishedAt) : new Date().toISOString();
    if (!at) return { error: "Yayın zamanı geçersiz." };
    if (Date.parse(at) > Date.now() + 60_000) return { error: "Yayın zamanı gelecekte olamaz." };
    const { repo, pin } = await loadPin(id);
    guard(pin, "MARK_PUBLISHED");
    const dup = (await repo.list("pinterestContent", { where: { externalPinId: pinId }, limit: 1 }))[0];
    if (dup && dup.id !== id) return { error: "Bu pin bağlantısı başka bir içeriğe kayıtlı." };
    await repo.update("pinterestContent", id, {
      status: "PUBLISHED",
      publishedAt: at,
      publishedBy: user.id,
      publishMethod: pin.handoffAt ? "MAKE_WEBHOOK" : "MANUAL",
      externalPinId: pinId,
      externalPinUrl: `https://www.pinterest.com/pin/${pinId}/`,
      lastError: null,
    });
    await audit("pinterest.published", "pinterest_content", id, { productId: pin.productId, pinId, method: pin.handoffAt ? "MAKE_WEBHOOK" : "MANUAL" });
    paths(pin.productId);
    return { ok: "Yayınlandı olarak işaretlendi. Performans verisini CSV veya elle ekleyebilirsiniz." };
  });
}

export async function archivePinAction(id: string): Promise<ActionState> {
  await requireAnyModule("pinterest");
  return wrap(async () => {
    const { repo, pin } = await loadPin(id);
    guard(pin, "ARCHIVE");
    await repo.update("pinterestContent", id, { status: "ARCHIVED" });
    await audit("pinterest.archive", "pinterest_content", id, { productId: pin.productId });
    paths(pin.productId);
    return { ok: "Arşivlendi." };
  });
}

// ───────────────────────────── Panolar ─────────────────────────────

const boardSchema = z.object({
  name: reqText("Pano adı", 100),
  description: optText(500),
  topics: list(20),
  externalBoardId: optText(64),
});

export async function createBoardAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("pinterest");
  return wrap(async () => {
    const p = boardSchema.safeParse(formObject(fd));
    if (!p.success) return { error: firstIssue(p.error) };
    const repo = await getRepository();
    const [b] = await repo.insert("pinterestBoards", [{ ...p.data, topics: p.data.topics.map((t) => t.toLowerCase()) }]);
    await audit("pinterest.board_create", "pinterest_board", b.id, { name: b.name });
    paths();
    return { ok: `Pano eklendi: ${b.name}` };
  });
}

export async function deleteBoardAction(id: string): Promise<ActionState> {
  await requireAnyModule("pinterest");
  return wrap(async () => {
    const repo = await getRepository();
    await repo.remove("pinterestBoards", id);
    await audit("pinterest.board_delete", "pinterest_board", id);
    paths();
    return { ok: "Pano silindi; pinlerdeki pano adı korunur." };
  });
}

// ───────────────────────────── Performans ─────────────────────────────

const day = z.preprocess(
  (v) => (typeof v === "string" ? v.trim() : v),
  z.string({ error: "Tarih gerekli." }).regex(/^\d{4}-\d{2}-\d{2}$/, "Tarih YYYY-MM-DD olmalı.").refine((s) => !Number.isNaN(Date.parse(s)), "Geçersiz tarih."),
);
const count = (label: string) => optNumber({ min: 0, int: true, label });
const pinMetricSchema = z
  .object({
    pin: reqText("Pin", 500),
    periodStart: day,
    periodEnd: day,
    impressions: count("Gösterim"),
    saves: count("Kaydetme"),
    pinClicks: count("Pin tıklaması"),
    outboundClicks: count("Dış bağlantı tıklaması"),
  })
  .refine((r) => r.periodEnd >= r.periodStart, { message: "Bitiş başlangıçtan önce olamaz.", path: ["periodEnd"] })
  .refine((r) => [r.impressions, r.saves, r.pinClicks, r.outboundClicks].some((x) => x !== null), { message: "En az bir metrik girin (boş = veri yok).", path: ["impressions"] });

async function saveMetrics(rows: z.infer<typeof pinMetricSchema>[], source: "MANUAL" | "CSV") {
  const repo = await getRepository();
  const pins = await repo.list("pinterestContent", { limit: 5000 });
  const errors: string[] = [];
  const resolved = rows.map((r, i) => {
    const pid = parsePinId(r.pin);
    const pin = pins.find((p) => (pid && p.externalPinId === pid) || p.id === r.pin);
    if (!pin) errors.push(`Satır ${i + 2}: pin bulunamadı (${r.pin}). Önce pini “Yayınlandı” olarak işaretleyin.`);
    else if (pin.status !== "PUBLISHED") errors.push(`Satır ${i + 2}: pin yayınlandı olarak işaretli değil.`);
    return { r, pin };
  });
  if (errors.length) return { errors, inserted: 0, productIds: [] as string[] };
  const existing = await repo.list("pinMetrics", { limit: 20000 });
  let inserted = 0;
  const fresh = resolved.filter(({ r, pin }) => {
    const dup = existing.find((m) => m.contentId === pin!.id && m.periodStart === r.periodStart && m.periodEnd === r.periodEnd);
    return !dup;
  });
  if (fresh.length)
    inserted = (
      await repo.insert(
        "pinMetrics",
        fresh.map(({ r, pin }) => ({
          contentId: pin!.id,
          periodStart: r.periodStart,
          periodEnd: r.periodEnd,
          impressions: r.impressions,
          saves: r.saves,
          pinClicks: r.pinClicks,
          outboundClicks: r.outboundClicks,
          source,
          origin: source === "CSV" ? ("IMPORTED" as const) : ("REAL" as const),
          collectedAt: new Date().toISOString(),
        })),
      )
    ).length;
  return { errors: [], inserted, skipped: resolved.length - fresh.length, productIds: [...new Set(resolved.map(({ pin }) => pin!.productId))] };
}

export async function addPinMetricAction(contentId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("pinterest");
  return wrap(async () => {
    const p = pinMetricSchema.safeParse({ ...formObject(fd), pin: contentId });
    if (!p.success) return { error: firstIssue(p.error) };
    const res = await saveMetrics([p.data], "MANUAL");
    if (res.errors.length) return { error: res.errors[0] };
    if (!res.inserted) return { error: "Bu dönem için kayıt zaten var." };
    await audit("pinterest.metric_add", "pinterest_content", contentId, { period: `${p.data.periodStart}..${p.data.periodEnd}` });
    res.productIds.forEach((id) => paths(id));
    return { ok: "Performans kaydedildi." };
  });
}

export async function importPinMetricsCsvAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("pinterest");
  return wrap(async () => {
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) return { error: "CSV dosyası seçin." };
    if (file.size > 10 * 1024 * 1024) return { error: "CSV 10 MB sınırını aşıyor." };
    const { rows, errors } = parseCsvRows(await file.text(), pinMetricSchema);
    if (errors.length) return { error: `${errors.length} satır hatalı; hiçbir satır içe aktarılmadı.`, details: errors.slice(0, 10) };
    const res = await saveMetrics(rows, "CSV");
    if (res.errors.length) return { error: `${res.errors.length} satır eşleşmedi; hiçbir satır içe aktarılmadı.`, details: res.errors.slice(0, 10) };
    await audit("import.pinterest_pin_metrics", "pinterest_pin_metric", null, { rows: res.inserted, skipped: res.skipped });
    paths();
    res.productIds.forEach((id) => paths(id));
    return { ok: `${res.inserted} performans satırı içe aktarıldı${res.skipped ? `, ${res.skipped} tekrar satır atlandı` : ""}.` };
  });
}
