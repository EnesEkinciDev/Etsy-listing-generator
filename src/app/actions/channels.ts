"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAnyModule } from "@/lib/auth/access";
import { requireUser } from "@/lib/auth/session";
import { audit, getRepository } from "@/lib/data";
import { CHANNEL_KINDS, CHANNEL_STATES, etsyListingIdFromUrl, shopifyProductInput } from "@/lib/domain/channels";
import { checkbox, firstIssue, formObject, optNumber, optUrl, reqText, zodFieldErrors } from "@/lib/forms";
import { ShopifyError, sendProduct, shopifyCredentials, testShopify } from "@/lib/integrations/shopify";
import { channelProductOf } from "@/lib/services/channel-products";
import type { ActionState } from "./products";

const pct = (label: string) => optNumber({ min: 0, max: 100, label }).transform((v) => (v === null ? null : Math.round(v * 100) / 10_000));

const channelSchema = z.object({
  name: reqText("Kanal adı", 60).refine((v) => v.length >= 2, "Kanal adı en az 2 karakter olmalı."),
  url: optUrl,
  priceAdjustmentPct: optNumber({ min: -90, max: 300, label: "Fiyat farkı %" }).transform((v) => v ?? 0),
  commissionPct: pct("Komisyon %"),
  paymentPct: pct("Ödeme ücreti %"),
  paymentFixed: optNumber({ min: 0, max: 100, label: "Sabit ödeme ücreti" }),
  active: checkbox,
});

function refresh(productId?: string) {
  revalidatePath("/channels");
  if (productId) revalidatePath(`/products/${productId}`);
}

const dbError = (e: unknown) => {
  const m = (e as Error).message;
  if (/benzersiz|duplicate|unique/i.test(m)) return "Bu adla ya da türde bir kanal zaten var.";
  if (/schema cache|does not exist/.test(m)) return "Veritabanı güncellemesi (20261224000001) henüz uygulanmamış.";
  return m;
};

export async function createChannelAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("listings");
  const kind = z.enum(CHANNEL_KINDS).safeParse(fd.get("kind"));
  const p = channelSchema.omit({ active: true }).safeParse(formObject(fd));
  if (!kind.success) return { error: "Kanal türü seçin." };
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const repo = await getRepository();
  try {
    if (kind.data !== "OTHER" && (await repo.list("salesChannels", { where: { kind: kind.data }, limit: 1 })).length) return { error: "Bu türde bir kanal zaten var; listeden düzenleyin." };
    const [c] = await repo.insert("salesChannels", [{ kind: kind.data, ...p.data, active: true }]);
    await audit("channel.create", "sales_channel", c.id, { kind: c.kind, name: c.name });
  } catch (e) {
    return { error: dbError(e) };
  }
  refresh();
  return { ok: "Kanal eklendi." };
}

export async function updateChannelAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("listings");
  const p = channelSchema.safeParse(formObject(fd));
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const repo = await getRepository();
  try {
    if (!(await repo.get("salesChannels", id))) return { error: "Kanal bulunamadı." };
    await repo.update("salesChannels", id, p.data);
    await audit("channel.update", "sales_channel", id, { fields: Object.keys(p.data), active: p.data.active });
  } catch (e) {
    return { error: dbError(e) };
  }
  refresh();
  return { ok: "Kaydedildi." };
}

export async function testShopifyAction(): Promise<ActionState> {
  await requireAnyModule("listings", "settings");
  const c = await shopifyCredentials();
  if (!c.ok) return { error: c.message };
  try {
    const shop = await testShopify(c.creds);
    await audit("shopify.test", "integration", "shopify", { ok: true });
    return shop.currency === "USD"
      ? { ok: `Bağlantı çalışıyor: ${shop.name} (USD).` }
      : { error: `${shop.name} bağlandı ama para birimi ${shop.currency}. Fiyatlar USD tutulduğu için ürün gönderilemez.` };
  } catch (e) {
    if (e instanceof ShopifyError) return { error: e.message };
    throw e;
  }
}

/** Ürünü Shopify'a taslak olarak gönderir (veya aynı ürünü günceller). Kullanıcı onay kutusu zorunlu. */
export async function sendToShopifyAction(productId: string, channelId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("listings");
  if (fd.get("confirm") !== "on") return { error: "Göndermek için onay kutusunu işaretleyin." };
  const repo = await getRepository();
  const [product, channel] = await Promise.all([repo.getProduct(productId), repo.get("salesChannels", channelId)]);
  if (!product) return { error: "Ürün bulunamadı." };
  if (!channel || channel.kind !== "SHOPIFY" || !channel.active) return { error: "Etkin bir Shopify kanalı bulunamadı." };
  const c = await shopifyCredentials();
  if (!c.ok) return { error: c.message };
  const cp = await channelProductOf(repo, product);
  if (cp.problems.length) return { error: "Ürün göndermeye hazır değil.", details: cp.problems };

  const [existing] = await repo.list("channelListings", { where: { productId, channelId }, limit: 1 });
  let sent;
  try {
    sent = await sendProduct(c.creds, shopifyProductInput(cp, channel, existing?.externalId ?? null));
  } catch (e) {
    if (!(e instanceof ShopifyError)) throw e;
    await audit("channel.send_failed", "product", productId, { channelId, error: e.message });
    return { error: e.message };
  }
  const row = { externalId: sent.id, lastSentAt: new Date().toISOString() };
  if (existing) await repo.update("channelListings", existing.id, { ...row, state: existing.state === "PREPARING" ? "SENT_DRAFT" : existing.state });
  else await repo.insert("channelListings", [{ ...row, productId, channelId, state: "SENT_DRAFT", externalUrl: null, confirmedBy: null }]);
  await audit("channel.send", "product", productId, { channelId, externalId: sent.id, status: sent.status, updated: Boolean(existing?.externalId), userConfirmed: true });
  refresh(productId);
  return { ok: existing?.externalId ? "Shopify'daki ürün güncellendi." : "Shopify'a taslak olarak gönderildi. Görselleri ekleyip yayını Shopify'da siz açın." };
}

const stateSchema = z.object({ state: z.enum(CHANNEL_STATES), externalUrl: optUrl });

/** Kanaldaki durumu kullanıcı beyanıyla kaydeder; sistem yayın yapmaz. */
export async function saveChannelStateAction(productId: string, channelId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("listings");
  const user = await requireUser();
  const p = stateSchema.safeParse(formObject(fd));
  if (!p.success) return { error: firstIssue(p.error) };
  const { state, externalUrl } = p.data;
  const repo = await getRepository();
  const [product, channel, [existing]] = await Promise.all([
    repo.getProduct(productId),
    repo.get("salesChannels", channelId),
    repo.list("channelListings", { where: { productId, channelId }, limit: 1 }),
  ]);
  if (!product || !channel) return { error: "Ürün veya kanal bulunamadı." };
  if (state === "LIVE" && !externalUrl) return { error: "Yayında olarak kaydetmek için ürünün kanaldaki bağlantısını girin." };
  const etsyId = channel.kind === "ETSY" && externalUrl ? etsyListingIdFromUrl(externalUrl) : null;
  if (channel.kind === "ETSY" && externalUrl && !etsyId) return { error: "Etsy ilan bağlantısı etsy.com/listing/… biçiminde olmalı." };
  // "Hazırlanıyor"a dönmek kanaldaki ürünle bağı koparır: sonraki gönderim yeni ürün açar.
  const externalId = state === "PREPARING" ? null : (etsyId ?? existing?.externalId ?? null);
  if (state === "SENT_DRAFT" && !externalId) return { error: "Bu durum yalnızca ürün gönderildikten sonra seçilebilir." };
  const row = { state, externalId, externalUrl, confirmedBy: state === "LIVE" ? user.label : null };
  if (existing) await repo.update("channelListings", existing.id, row);
  else await repo.insert("channelListings", [{ ...row, productId, channelId, lastSentAt: null }]);
  if (etsyId && state === "LIVE" && product.etsyListingId !== etsyId) await repo.updateProduct(productId, { etsyListingId: etsyId });
  await audit("channel.state", "product", productId, { channelId, from: existing?.state ?? null, to: state, externalUrl });
  refresh(productId);
  return { ok: "Kanal durumu kaydedildi." };
}
