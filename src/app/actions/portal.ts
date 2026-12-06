"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { formObject, optNumber, optText, zodFieldErrors } from "@/lib/forms";
import { portalShopSchema } from "@/lib/domain/client-applications";
import { toPeriodMonth } from "@/lib/domain/client-orders";
import { randomUUID } from "node:crypto";
import { formatMoney } from "@/lib/domain/client-orders";
import { priceOrder } from "@/lib/domain/client-pricing";
import { attachSizeAndFinish } from "@/lib/domain/figure-sizes";
import { FIGURE_FINISHES, FINISH_LABELS_EN } from "@/lib/domain/figures";
import {
  getPortal,
  insertPortalOrders,
  listPortalPriceRules,
  listPortalSizes,
  portalAudit,
  PORTAL_CLIENT_COOKIE,
  requirePortal,
  upsertPortalEarning,
} from "@/lib/portal";
import { parseOrderFile } from "@/lib/services/client-import";
import type { ActionState } from "./products";

/** Müşteri: Etsy sipariş dosyasını (CSV / .xlsx) yükler. Var olan siparişler atlanır. */
export async function portalUploadOrdersAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let ctx;
  try {
    ctx = await requirePortal();
  } catch (e) {
    return { error: (e as Error).message };
  }
  const parsed = await parseOrderFile(fd.get("file"));
  if (parsed.errors.length) return { error: `${parsed.errors.length} sorun bulundu; hiçbir satır alınmadı.`, details: parsed.errors.slice(0, 10) };
  if (parsed.rows.length === 0) return { error: "Dosyada sipariş satırı yok." };
  let res;
  try {
    const [rules, sizes] = await Promise.all([listPortalPriceRules(ctx), listPortalSizes(ctx)]);
    res = await insertPortalOrders(
      ctx,
      attachSizeAndFinish(parsed.rows, sizes).map((r) => ({
        ...r,
        ...priceOrder(rules, ctx.client.id, r),
        priceManual: false,
        clientId: ctx.client.id,
        uploadedBy: ctx.user.id,
        origin: "IMPORTED" as const,
        status: "RECEIVED" as const,
        trackingCode: null,
        teamNote: null,
      })),
    );
  } catch (e) {
    return { error: (e as Error).message };
  }
  await portalAudit(ctx, "client_portal.orders_import", { source: parsed.source, ...res });
  revalidatePath("/portal", "layout");
  return { ok: `${res.inserted} yeni sipariş satırı eklendi${res.skipped ? `, ${res.skipped} satır zaten vardı (atlandı)` : ""}.${dueText(res.due, res.unpriced)}` };
}

const dueText = (due: number | null, unpriced: number) =>
  (due !== null ? ` Bu yüklemede ödenecek tutar: ${formatMoney(due)}.` : "") +
  (unpriced ? ` ${unpriced} satırın fiyatı listede yok; ekibimiz fiyatlandıracak.` : "");

const manualOrderSchema = z.object({
  ruleId: z.uuid({ error: "Fiyat listesinden bir ürün seçin." }),
  quantity: optNumber({ min: 1, max: 999, int: true, label: "Adet" }).refine((v) => v !== null, "Adet gerekli."),
  variations: optText(300),
  orderRef: optText(60),
  shipName: optText(120),
  shipAddress1: optText(200),
  shipAddress2: optText(200),
  shipCity: optText(120),
  shipState: optText(60),
  shipZip: optText(20),
  shipCountry: optText(60),
});

/** Müşteri: fiyat listesinden tek bir sipariş girer; tutar anında hesaplanır. */
export async function portalCreateOrderAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let ctx;
  try {
    ctx = await requirePortal();
  } catch (e) {
    return { error: (e as Error).message };
  }
  const p = manualOrderSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const v = p.data;
  const rules = await listPortalPriceRules(ctx);
  const rule = rules.find((r) => r.id === v.ruleId);
  if (!rule) return { error: "Seçilen ürün fiyat listesinde yok." };
  const row = {
    dedupeKey: v.orderRef ? `M:${v.orderRef}:${rule.id}:${v.variations ?? ""}` : `M:${randomUUID()}`,
    sourceType: "MANUAL" as const,
    externalOrderId: v.orderRef,
    transactionId: null,
    saleDate: new Date().toISOString().slice(0, 10),
    itemName: rule.label,
    variations: v.variations,
    sku: rule.sku,
    quantity: v.quantity,
    itemTotal: null,
    currency: rule.currency,
    shipName: v.shipName,
    shipAddress1: v.shipAddress1,
    shipAddress2: v.shipAddress2,
    shipCity: v.shipCity,
    shipState: v.shipState,
    shipZip: v.shipZip,
    shipCountry: v.shipCountry,
    dateShipped: null,
    sizeId: rule.sizeId,
    finish: rule.finish,
  };
  let res;
  try {
    res = await insertPortalOrders(ctx, [
      {
        ...row,
        ...priceOrder(rules, ctx.client.id, row, rule.id),
        priceManual: false,
        clientId: ctx.client.id,
        uploadedBy: ctx.user.id,
        origin: "REAL",
        status: "RECEIVED",
        trackingCode: null,
        teamNote: null,
      },
    ]);
  } catch (e) {
    return { error: (e as Error).message };
  }
  if (res.inserted === 0) return { error: "Bu sipariş numarasıyla aynı ürün zaten girilmiş." };
  await portalAudit(ctx, "client_portal.order_create", { ruleId: rule.id, quantity: v.quantity, due: res.due });
  revalidatePath("/portal", "layout");
  return { ok: `Sipariş alındı.${dueText(res.due, res.unpriced)}` };
}

const sizedOrderSchema = z.object({
  itemName: z.string().trim().min(2, "Figür adını yazın.").max(200),
  sizeId: z.uuid({ error: "Boy seçin." }),
  finish: z.enum(FIGURE_FINISHES, { error: "Boyalı / boyasız seçin." }),
  quantity: optNumber({ min: 1, max: 999, int: true, label: "Adet" }).refine((v) => v !== null, "Adet gerekli."),
  sku: optText(80),
  note: optText(300),
  orderRef: optText(60),
  shipName: optText(120),
  shipAddress1: optText(200),
  shipAddress2: optText(200),
  shipCity: optText(120),
  shipState: optText(60),
  shipZip: optText(20),
  shipCountry: optText(60),
});

/** Müşteri: boy listesinden boy + bitiş seçerek sipariş girer; tutar veritabanında boy fiyatından hesaplanır. */
export async function portalCreateSizedOrderAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let ctx;
  try {
    ctx = await requirePortal();
  } catch (e) {
    return { error: (e as Error).message };
  }
  const p = sizedOrderSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const v = p.data;
  const [sizes, rules] = await Promise.all([listPortalSizes(ctx), listPortalPriceRules(ctx)]);
  const size = sizes.find((s) => s.id === v.sizeId);
  if (!size) return { error: "Seçilen boy listede yok." };
  const variations = [`Size: ${size.label}`, `Finish: ${FINISH_LABELS_EN[v.finish]}`, v.note].filter(Boolean).join(", ");
  const row = {
    dedupeKey: v.orderRef ? `S:${v.orderRef}:${v.itemName.toLowerCase()}:${size.id}:${v.finish}` : `S:${randomUUID()}`,
    sourceType: "MANUAL" as const,
    externalOrderId: v.orderRef,
    transactionId: null,
    saleDate: new Date().toISOString().slice(0, 10),
    itemName: v.itemName,
    variations,
    sku: v.sku,
    quantity: v.quantity,
    itemTotal: null,
    currency: "USD",
    shipName: v.shipName,
    shipAddress1: v.shipAddress1,
    shipAddress2: v.shipAddress2,
    shipCity: v.shipCity,
    shipState: v.shipState,
    shipZip: v.shipZip,
    shipCountry: v.shipCountry,
    dateShipped: null,
    sizeId: size.id,
    finish: v.finish,
  };
  let res;
  try {
    res = await insertPortalOrders(ctx, [
      {
        ...row,
        ...priceOrder(rules, ctx.client.id, row),
        priceManual: false,
        clientId: ctx.client.id,
        uploadedBy: ctx.user.id,
        origin: "REAL",
        status: "RECEIVED",
        trackingCode: null,
        teamNote: null,
      },
    ]);
  } catch (e) {
    return { error: (e as Error).message };
  }
  if (res.inserted === 0) return { error: "Bu sipariş numarasıyla aynı figür ve boy zaten girilmiş." };
  await portalAudit(ctx, "client_portal.order_create_sized", { sizeId: size.id, finish: v.finish, quantity: v.quantity, due: res.due });
  revalidatePath("/portal", "layout");
  return { ok: `Sipariş alındı.${dueText(res.due, res.unpriced)}` };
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
  clientNote: optText(1000),
});

/** Müşteri: bir ayın Etsy kazançlarını girer / günceller. Boş alan "veri yok" olarak kalır. */
export async function portalSaveEarningAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let ctx;
  try {
    ctx = await requirePortal();
  } catch (e) {
    return { error: (e as Error).message };
  }
  const p = earningSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const v = p.data;
  if ([v.grossSales, v.etsyFees, v.adSpend, v.netEarnings].every((x) => x === null)) return { error: "En az bir tutar girin." };
  try {
    await upsertPortalEarning(ctx, {
      periodMonth: v.month,
      grossSales: v.grossSales,
      etsyFees: v.etsyFees,
      adSpend: v.adSpend,
      netEarnings: v.netEarnings,
      currency: "USD",
      clientNote: v.clientNote,
    });
  } catch (e) {
    return { error: (e as Error).message };
  }
  await portalAudit(ctx, "client_portal.earning_save", { month: v.month });
  revalidatePath("/portal", "layout");
  return { ok: "Kazanç kaydedildi." };
}

/** Birden fazla müşteriye bağlı kullanıcı için müşteri seçimi. */
export async function portalSwitchClientAction(fd: FormData) {
  const id = z.uuid().safeParse(fd.get("clientId"));
  const p = await getPortal();
  if (!id.success || p.kind !== "ok" || !p.clients.some((c) => c.id === id.data)) return;
  await portalAudit(p, "client_portal.switch", { to: id.data });
  (await cookies()).set(PORTAL_CLIENT_COOKIE, id.data, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/portal" });
  redirect("/portal");
}

/** Müşteri: kendi mağaza bilgilerini (Etsy adı/linki, iletişim) tanımlar. Yalnızca bu alanlar (DB fonksiyonu). */
export async function portalUpdateShopAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let ctx;
  try {
    ctx = await requirePortal();
  } catch (e) {
    return { error: (e as Error).message };
  }
  const p = portalShopSchema.safeParse(formObject(fd));
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const { error } = await ctx.sb.rpc("portal_update_shop", {
    p_client: ctx.client.id,
    p_contact_name: p.data.contactName,
    p_phone: p.data.phone,
    p_etsy_shop_name: p.data.etsyShopName,
    p_etsy_shop_url: p.data.etsyShopUrl,
  });
  if (error) return { error: `Kaydedilemedi: ${error.message}` };
  await portalAudit(ctx, "client_portal.shop_update", { etsyShopName: p.data.etsyShopName });
  revalidatePath("/portal", "layout");
  return { ok: "Mağaza bilgileriniz kaydedildi." };
}

/** Müşteri: karşılama kartını kapatır (“Kurulumu tamamladım”). */
export async function portalCompleteOnboardingAction(): Promise<void> {
  const ctx = await requirePortal();
  const { error } = await ctx.sb.rpc("portal_complete_onboarding", { p_client: ctx.client.id });
  if (error) throw new Error(`Kaydedilemedi: ${error.message}`);
  await portalAudit(ctx, "client_portal.onboarding_done", {});
  revalidatePath("/portal", "layout");
}
