"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { permissionError, requireAdmin, requireModule } from "@/lib/auth/access";
import { backendMode } from "@/lib/config/env";
import { audit, getRepository } from "@/lib/data";
import { CLIENT_ORDER_STATUSES, formatMoney, isOpenOrder, toPeriodMonth } from "@/lib/domain/client-orders";
import { existingAccountNote } from "@/lib/domain/account-access";
import { priceOrder } from "@/lib/domain/client-pricing";
import { attachSizeAndFinish } from "@/lib/domain/figure-sizes";
import { FIGURE_FINISHES } from "@/lib/domain/figures";
import { normalizeShopUrl } from "@/lib/domain/client-applications";
import { grantPortalAccess } from "@/lib/auth/portal-access";
import { checkbox, enumOrNull, optNumber, optText, reqText, formObject, zodFieldErrors } from "@/lib/forms";
import { parseOrderFile } from "@/lib/services/client-import";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ActionState } from "./products";

const clientSchema = z.object({
  name: reqText("Müşteri adı", 120).refine((v) => v.length >= 2, "Müşteri adı en az 2 karakter."),
  contactEmail: z.preprocess((v) => (v === undefined || (typeof v === "string" && v.trim() === "") ? null : v), z.email("Geçerli bir e-posta girin.").max(254).nullable()),
  contactName: optText(120),
  phone: optText(40),
  etsyShopName: optText(120),
  etsyShopUrl: z.preprocess(
    (v) => (v === undefined || (typeof v === "string" && v.trim() === "") ? null : v),
    z
      .string()
      .max(300)
      .nullable()
      .transform((v, ctx) => {
        if (v === null) return null;
        const n = normalizeShopUrl(v);
        if (!n) {
          ctx.addIssue({ code: "custom", message: "Geçerli bir Etsy mağaza linki girin." });
          return z.NEVER;
        }
        return n;
      }),
  ),
  notes: optText(2000),
});

export async function createClientAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireModule("clients");
  const p = clientSchema.safeParse(formObject(fd));
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const repo = await getRepository();
  try {
    const [c] = await repo.insert("figureClients", [{ ...p.data, active: true, onboardedAt: null }]);
    await audit("client.create", "figure_client", c.id, { name: c.name });
  } catch (e) {
    return { error: /benzersiz/.test((e as Error).message) ? "Bu adla bir müşteri zaten var." : (e as Error).message };
  }
  revalidatePath("/clients");
  return { ok: "Müşteri eklendi." };
}

export async function updateClientAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireModule("clients");
  const p = clientSchema.extend({ active: checkbox }).safeParse(formObject(fd));
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const repo = await getRepository();
  try {
    await repo.update("figureClients", id, p.data);
  } catch (e) {
    return { error: (e as Error).message };
  }
  await audit("client.update", "figure_client", id, { name: p.data.name, active: p.data.active });
  revalidatePath(`/clients/${id}`);
  return { ok: "Müşteri güncellendi." };
}

/** Sahip: müşteriye portal girişi verir (davet e-postası ya da var olan hesabı bağlar). */
export async function inviteClientUserAction(clientId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const access = await requireAdmin();
  if (backendMode() !== "supabase") return { error: "Müşteri portalı girişleri yalnızca Supabase modunda verilir." };
  const email = z.email("Geçerli bir e-posta girin.").max(254).safeParse(String(fd.get("email") ?? "").trim().toLowerCase());
  if (!email.success) return { error: email.error.issues[0].message, fieldErrors: { email: email.error.issues[0].message } };
  const repo = await getRepository();
  const client = await repo.get("figureClients", clientId);
  if (!client) return { error: "Müşteri bulunamadı." };
  let user;
  try {
    user = await grantPortalAccess(clientId, access.workspaceId, email.data);
  } catch (e) {
    return { error: (e as Error).message };
  }
  await audit("client.portal_invite", "figure_client", clientId, { email: email.data, emailSent: user.invited });
  revalidatePath(`/clients/${clientId}`);
  return {
    ok: user.invited
      ? `${email.data} adresine davet gönderildi. Şifresini belirleyince doğrudan müşteri portalına girer.`
      : `Portal erişimi verildi. ${existingAccountNote(email.data, user)}`,
  };
}

export async function removeClientUserAction(clientId: string, userId: string): Promise<void> {
  await requireAdmin();
  if (backendMode() !== "supabase") return;
  const sb = await createSupabaseServerClient();
  const { error } = await sb.from("client_users").delete().eq("client_id", clientId).eq("user_id", userId);
  if (error) throw new Error(`Portal erişimi kaldırılamadı: ${error.message}`);
  await audit("client.portal_revoke", "figure_client", clientId, { userId });
  revalidatePath(`/clients/${clientId}`);
}

/** Ekip: müşteri adına sipariş dosyası yükler. */
export async function importClientOrdersAction(clientId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireModule("clients");
  const repo = await getRepository();
  const client = await repo.get("figureClients", clientId);
  if (!client) return { error: "Müşteri bulunamadı." };
  const parsed = await parseOrderFile(fd.get("file"));
  if (parsed.errors.length) return { error: `${parsed.errors.length} sorun bulundu; hiçbir satır alınmadı.`, details: parsed.errors.slice(0, 10) };
  const existing = new Set((await repo.list("clientOrders", { where: { clientId }, limit: 100_000 })).map((o) => o.dedupeKey));
  const sizes = (await repo.listSizes()).filter((s) => s.kind === "FIGURE_HEIGHT");
  const fresh = attachSizeAndFinish(
    parsed.rows.filter((r) => !existing.has(r.dedupeKey)),
    sizes,
  );
  let due: number | null = null;
  if (fresh.length) {
    const rules = await repo.list("clientPriceRules", { limit: 10_000 });
    const inserted = await repo.insert(
      "clientOrders",
      fresh.map((r) => ({
        ...r,
        ...priceOrder(rules, clientId, r),
        priceManual: false,
        clientId,
        uploadedBy: null,
        origin: "IMPORTED" as const,
        status: "RECEIVED" as const,
        trackingCode: null,
        teamNote: null,
      })),
    );
    for (const o of inserted) if (o.amountDue !== null) due = Math.round(((due ?? 0) + o.amountDue) * 100) / 100;
  }
  await audit("client.orders_import", "figure_client", clientId, { source: parsed.source, inserted: fresh.length, skipped: parsed.rows.length - fresh.length });
  revalidatePath(`/clients/${clientId}`);
  return {
    ok: `${fresh.length} yeni sipariş satırı eklendi${parsed.rows.length - fresh.length ? `, ${parsed.rows.length - fresh.length} satır zaten vardı` : ""}.${due !== null ? ` Ödenecek: ${formatMoney(due)}.` : ""}`,
  };
}

const orderStatusSchema = z.object({ orderId: z.uuid({ error: "Geçersiz sipariş." }), status: z.enum(CLIENT_ORDER_STATUSES, { error: "Durum seçin." }) });

/** Ekip: yalnızca siparişin durumunu değiştirir (listedeki açılır menü). */
export async function setClientOrderStatusAction(orderId: string, status: string): Promise<ActionState> {
  await requireModule("clients");
  const p = orderStatusSchema.safeParse({ orderId, status });
  if (!p.success) return { error: p.error.issues[0].message };
  const repo = await getRepository();
  const current = await repo.get("clientOrders", p.data.orderId);
  if (!current) return { error: "Sipariş bulunamadı." };
  if (current.status === p.data.status) return { ok: "Kaydedildi." };
  try {
    await repo.update("clientOrders", current.id, { status: p.data.status });
  } catch (e) {
    return { error: (e as Error).message };
  }
  await audit("client.order_status", "client_order", current.id, { from: current.status, to: p.data.status, clientId: current.clientId });
  revalidatePath(`/clients/${current.clientId}`);
  revalidatePath("/clients");
  revalidatePath("/client-orders");
  return { ok: "Kaydedildi." };
}

const orderUpdateSchema = z.object({
  trackingCode: optText(120),
  teamNote: optText(1000),
  /** Boş = fiyat listesinden otomatik; dolu = elle tutar. */
  manualAmount: optNumber({ min: 0, max: 1_000_000, label: "Tutar" }),
});

export async function updateClientOrderAction(orderId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireModule("clients");
  const p = orderUpdateSchema.safeParse(formObject(fd));
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const repo = await getRepository();
  const current = await repo.get("clientOrders", orderId);
  if (!current) return { error: "Sipariş bulunamadı." };
  const { manualAmount, ...rest } = p.data;
  // Elle tutar alanı yalnızca “Fiyat yönetimi” yetkisi olanlara gösterilir. Alan formda yoksa fiyata dokunulmaz.
  const fieldSent = fd.has("manualAmount");
  const manualChange = fieldSent && (manualAmount !== null ? !current.priceManual || current.amountDue !== manualAmount : current.priceManual);
  if (manualChange) {
    const denied = await permissionError("price-management");
    if (denied) return { error: denied };
  }
  let pricing;
  if (!manualChange) pricing = {};
  else if (manualAmount !== null) pricing = { priceManual: true, amountDue: manualAmount, unitPrice: null, priceRuleId: null };
  else {
    // Elle tutar kaldırıldı: fiyat listesine dön.
    const rules = await repo.list("clientPriceRules", { limit: 10_000 });
    pricing = { priceManual: false, ...priceOrder(rules, current.clientId, current) };
  }
  let order;
  try {
    order = await repo.update("clientOrders", orderId, { ...rest, ...pricing });
  } catch (e) {
    return { error: (e as Error).message };
  }
  await audit("client.order_update", "client_order", orderId, { clientId: order.clientId, manualAmount });
  revalidatePath(`/clients/${order.clientId}`);
  revalidatePath("/client-orders");
  return { ok: "Kaydedildi." };
}

export async function deleteClientOrderAction(orderId: string): Promise<void> {
  await requireModule("clients");
  const repo = await getRepository();
  const order = await repo.get("clientOrders", orderId);
  if (!order) return;
  await repo.remove("clientOrders", orderId);
  await audit("client.order_delete", "client_order", orderId, { clientId: order.clientId, externalOrderId: order.externalOrderId });
  revalidatePath(`/clients/${order.clientId}`);
  revalidatePath("/client-orders");
}

const money = optNumber({ min: 0, max: 10_000_000 });
const earningSchema = z.object({
  month: z.string().transform((v, ctx) => {
    const p = toPeriodMonth(v);
    if (!p) {
      ctx.addIssue({ code: "custom", message: "Ay seçin (YYYY-AA)." });
      return z.NEVER;
    }
    return p;
  }),
  grossSales: money,
  etsyFees: money,
  adSpend: money,
  netEarnings: optNumber({ min: -10_000_000, max: 10_000_000 }),
  ourShare: money,
  teamNote: optText(1000),
});

/** Ekip: aylık kazanç satırı ekler/günceller (bizim payımız dahil). */
export async function saveClientEarningAction(clientId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireModule("clients");
  const p = earningSchema.safeParse(formObject(fd));
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const { month, ...v } = p.data;
  if ([v.grossSales, v.etsyFees, v.adSpend, v.netEarnings, v.ourShare].every((x) => x === null)) return { error: "En az bir tutar girin." };
  const repo = await getRepository();
  const existing = (await repo.list("clientEarnings", { where: { clientId, periodMonth: month }, limit: 1 }))[0];
  try {
    if (existing) await repo.update("clientEarnings", existing.id, v);
    else
      await repo.insert("clientEarnings", [
        { clientId, periodMonth: month, ...v, currency: "USD", clientNote: null, origin: "REAL", enteredBy: null },
      ]);
  } catch (e) {
    return { error: (e as Error).message };
  }
  await audit("client.earning_save", "figure_client", clientId, { month });
  revalidatePath(`/clients/${clientId}`);
  return { ok: "Kazanç kaydedildi." };
}

// ───────────────────────────── Fiyat listesi ─────────────────────────────

const ruleSchema = z
  .object({
    label: reqText("Ürün adı", 160),
    sku: optText(80),
    keyword: optText(120),
    variationKeyword: optText(120),
    sizeId: z.preprocess((v) => (v === "" || v === undefined ? null : v), z.uuid({ error: "Geçersiz boy." }).nullable()),
    finish: enumOrNull(FIGURE_FINISHES, "Bitiş"),
    unitPrice: optNumber({ min: 0, max: 1_000_000, label: "Birim fiyat" }).refine((v) => v !== null, "Birim fiyat gerekli."),
    note: optText(500),
  })
  .refine((v) => v.sku !== null || v.keyword !== null || v.sizeId !== null, {
    message: "SKU, ürün adında geçen bir kelime veya bir boy seçin.",
    path: ["keyword"],
  })
  .refine((v) => v.finish === null || v.sizeId !== null, { message: "Bitiş seçmek için önce boy seçin.", path: ["finish"] });

async function sizeBelongsToShop(sizeId: string | null) {
  if (sizeId === null) return true;
  const repo = await getRepository();
  return (await repo.listSizes()).some((s) => s.id === sizeId && s.kind === "FIGURE_HEIGHT");
}

/** Ekip: fiyat kuralı ekler. clientId null = tüm müşteriler için varsayılan. */
export async function savePriceRuleAction(clientId: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireModule("clients");
  const denied = await permissionError("price-management");
  if (denied) return { error: denied };
  const p = ruleSchema.safeParse(formObject(fd));
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const repo = await getRepository();
  if (clientId && !(await repo.get("figureClients", clientId))) return { error: "Müşteri bulunamadı." };
  if (!(await sizeBelongsToShop(p.data.sizeId))) return { error: "Boy bulunamadı." };
  const [rule] = await repo.insert("clientPriceRules", [{ ...p.data, unitPrice: p.data.unitPrice!, clientId, currency: "USD", active: true }]);
  await audit("client.price_rule_create", "client_price_rule", rule.id, { clientId, label: rule.label, unitPrice: rule.unitPrice });
  revalidatePath("/clients", "layout");
  revalidatePath("/sizes");
  return { ok: "Fiyat eklendi. Mevcut siparişlere uygulamak için “Fiyatları yeniden uygula”ya basın." };
}

export async function updatePriceRuleAction(ruleId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireModule("clients");
  const denied = await permissionError("price-management");
  if (denied) return { error: denied };
  const p = ruleSchema.safeParse(formObject(fd));
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const active = fd.get("active") === "on";
  if (!(await sizeBelongsToShop(p.data.sizeId))) return { error: "Boy bulunamadı." };
  const repo = await getRepository();
  try {
    await repo.update("clientPriceRules", ruleId, { ...p.data, unitPrice: p.data.unitPrice!, active });
  } catch (e) {
    return { error: (e as Error).message };
  }
  await audit("client.price_rule_update", "client_price_rule", ruleId, { unitPrice: p.data.unitPrice, active });
  revalidatePath("/clients", "layout");
  revalidatePath("/sizes");
  return { ok: "Kaydedildi." };
}

export async function deletePriceRuleAction(ruleId: string): Promise<void> {
  await requireModule("clients");
  if (await permissionError("price-management")) return;
  const repo = await getRepository();
  const rule = await repo.get("clientPriceRules", ruleId);
  if (!rule) return;
  await repo.remove("clientPriceRules", ruleId);
  await audit("client.price_rule_delete", "client_price_rule", ruleId, { label: rule.label });
  revalidatePath("/clients", "layout");
  revalidatePath("/sizes");
}

/**
 * Ekip: fiyat listesini müşterinin mevcut siparişlerine yeniden uygular.
 * Elle tutar girilmiş, iptal edilmiş veya gönderilmiş satırlara dokunmaz.
 */
export async function repriceClientOrdersAction(clientId: string, prev: ActionState, fd: FormData): Promise<ActionState> {
  void prev;
  void fd;
  await requireModule("clients");
  const repo = await getRepository();
  const [rules, orders] = await Promise.all([repo.list("clientPriceRules", { limit: 10_000 }), repo.list("clientOrders", { where: { clientId }, limit: 100_000 })]);
  let changed = 0;
  for (const o of orders) {
    if (o.priceManual || !isOpenOrder(o.status)) continue;
    const next = priceOrder(rules, clientId, o, o.sourceType === "MANUAL" ? o.priceRuleId : null);
    if (next.amountDue === o.amountDue && next.priceRuleId === o.priceRuleId && next.unitPrice === o.unitPrice) continue;
    await repo.update("clientOrders", o.id, next);
    changed++;
  }
  await audit("client.reprice", "figure_client", clientId, { changed });
  revalidatePath(`/clients/${clientId}`);
  revalidatePath("/client-orders");
  return { ok: changed ? `${changed} satırın tutarı güncellendi.` : "Değişen tutar yok." };
}

