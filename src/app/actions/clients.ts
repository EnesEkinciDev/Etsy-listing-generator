"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin, requireModule } from "@/lib/auth/access";
import { inviteOrFindUser } from "@/lib/auth/invite";
import { backendMode } from "@/lib/config/env";
import { audit, getRepository } from "@/lib/data";
import { getActiveShop } from "@/lib/data/shops";
import { CLIENT_ORDER_STATUSES, toPeriodMonth } from "@/lib/domain/client-orders";
import { checkbox, optNumber, optText, reqText, formObject, zodFieldErrors } from "@/lib/forms";
import { parseOrderFile } from "@/lib/services/client-import";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ActionState } from "./products";

const clientSchema = z.object({
  name: reqText("Müşteri adı", 120).refine((v) => v.length >= 2, "Müşteri adı en az 2 karakter."),
  contactEmail: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), z.email("Geçerli bir e-posta girin.").max(254).nullable()),
  etsyShopName: optText(120),
  notes: optText(2000),
});

async function figureShopOnly(): Promise<string | null> {
  return (await getActiveShop()).businessType === "FIGURE_3D" ? null : "3D müşterileri yalnızca 3D figür mağazasında yönetilir. Sol menüden mağazayı değiştirin.";
}

export async function createClientAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireModule("clients");
  const wrong = await figureShopOnly();
  if (wrong) return { error: wrong };
  const p = clientSchema.safeParse(formObject(fd));
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const repo = await getRepository();
  try {
    const [c] = await repo.insert("figureClients", [{ ...p.data, active: true }]);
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
    user = await inviteOrFindUser(email.data);
  } catch (e) {
    return { error: (e as Error).message };
  }
  const sb = await createSupabaseServerClient();
  const member = await sb.from("workspace_members").select("user_id").eq("user_id", user.userId).limit(1);
  if (member.data?.length) return { error: "Bu e-posta bir ekip üyesine ait. Müşteri girişi için ayrı bir e-posta kullanın." };
  const { error } = await sb.from("client_users").upsert({ client_id: clientId, user_id: user.userId, workspace_id: access.workspaceId, email: email.data }, { onConflict: "client_id,user_id" });
  if (error) return { error: `Portal erişimi kaydedilemedi: ${error.message}` };
  await audit("client.portal_invite", "figure_client", clientId, { email: email.data, emailSent: user.invited });
  revalidatePath(`/clients/${clientId}`);
  return {
    ok: user.invited
      ? `${email.data} adresine davet gönderildi. Şifresini belirleyince doğrudan müşteri portalına girer.`
      : `${email.data} zaten kayıtlı; portal erişimi verildi.`,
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
  const fresh = parsed.rows.filter((r) => !existing.has(r.dedupeKey));
  if (fresh.length) {
    await repo.insert(
      "clientOrders",
      fresh.map((r) => ({ ...r, clientId, uploadedBy: null, origin: "IMPORTED" as const, status: "RECEIVED" as const, trackingCode: null, teamNote: null })),
    );
  }
  await audit("client.orders_import", "figure_client", clientId, { source: parsed.source, inserted: fresh.length, skipped: parsed.rows.length - fresh.length });
  revalidatePath(`/clients/${clientId}`);
  return { ok: `${fresh.length} yeni sipariş satırı eklendi${parsed.rows.length - fresh.length ? `, ${parsed.rows.length - fresh.length} satır zaten vardı` : ""}.` };
}

const orderUpdateSchema = z.object({
  status: z.enum(CLIENT_ORDER_STATUSES, { error: "Durum seçin." }),
  trackingCode: optText(120),
  teamNote: optText(1000),
});

export async function updateClientOrderAction(orderId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireModule("clients");
  const p = orderUpdateSchema.safeParse(formObject(fd));
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const repo = await getRepository();
  let order;
  try {
    order = await repo.update("clientOrders", orderId, p.data);
  } catch (e) {
    return { error: (e as Error).message };
  }
  await audit("client.order_update", "client_order", orderId, { status: p.data.status, clientId: order.clientId });
  revalidatePath(`/clients/${order.clientId}`);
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
