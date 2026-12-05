"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { optNumber, optText, zodFieldErrors } from "@/lib/forms";
import { toPeriodMonth } from "@/lib/domain/client-orders";
import { getPortal, insertPortalOrders, portalAudit, PORTAL_CLIENT_COOKIE, requirePortal, upsertPortalEarning } from "@/lib/portal";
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
    res = await insertPortalOrders(
      ctx,
      parsed.rows.map((r) => ({ ...r, clientId: ctx.client.id, uploadedBy: ctx.user.id, origin: "IMPORTED" as const, status: "RECEIVED" as const, trackingCode: null, teamNote: null })),
    );
  } catch (e) {
    return { error: (e as Error).message };
  }
  await portalAudit(ctx, "client_portal.orders_import", { source: parsed.source, ...res });
  revalidatePath("/portal", "layout");
  return { ok: `${res.inserted} yeni sipariş satırı eklendi${res.skipped ? `, ${res.skipped} satır zaten vardı (atlandı)` : ""}.` };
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
