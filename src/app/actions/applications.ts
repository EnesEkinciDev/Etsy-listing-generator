"use server";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/access";
import { inviteAvailable } from "@/lib/auth/invite";
import { grantPortalAccess, grantStudioAccess } from "@/lib/auth/portal-access";
import { requireUser } from "@/lib/auth/session";
import { backendMode, env } from "@/lib/config/env";
import { audit, getRepository, localRepositoryForPublicApplication } from "@/lib/data";
import { existingAccountNote } from "@/lib/domain/account-access";
import { applicationErrorMessage, applicationSchema, clientDraftFromApplication } from "@/lib/domain/client-applications";
import { checkbox, formObject, optText, zodFieldErrors } from "@/lib/forms";
import { getApplication, isPlatformAdmin, updateApplication } from "@/lib/services/applications";
import type { ActionState } from "./products";

// ───────────────────────────── Herkese açık başvuru ─────────────────────────────

/** Süreç içi kaba sınırlayıcı (IP özeti başına 10 dakikada 5 başvuru). Asıl sınır veritabanında. */
const hits = new Map<string, number[]>();
async function rateLimited(): Promise<boolean> {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "local").split(",")[0].trim();
  const key = createHash("sha256").update(ip).digest("hex").slice(0, 16);
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < 10 * 60_000);
  if (recent.length >= 5) return true;
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) hits.clear();
  return false;
}

/**
 * /basvuru formu. Oturum gerektirmeyen TEK eylemdir: hesap açmaz, yalnızca bir
 * başvuru kaydı bırakır. Supabase'de doğrudan tablo izni yoktur; kayıt
 * submit_client_application() fonksiyonuyla (uzunluk, tekrar ve hız sınırı) eklenir.
 * Denetim kaydı (audit) sahibin onay/ret kararında tutulur.
 */
export async function submitApplicationAction(_: ActionState, fd: FormData): Promise<ActionState> {
  // Bot tuzağı: görünmeyen alan doluysa sessizce "alındı" deriz.
  if (String(fd.get("website") ?? "").trim() !== "") return { ok: "sent" };
  const p = applicationSchema.safeParse(formObject(fd));
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  if (await rateLimited()) return { error: "Çok fazla deneme. Birkaç dakika sonra tekrar deneyin." };
  const a = p.data;

  if (backendMode() === "supabase") {
    const e = env();
    const anon = createClient(e.NEXT_PUBLIC_SUPABASE_URL!, e.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error } = await anon.rpc("submit_client_application", {
      p_kind: a.kind,
      p_business_type: a.businessType,
      p_contact_name: a.contactName,
      p_email: a.email,
      p_phone: a.phone,
      p_etsy_shop_name: a.etsyShopName,
      p_etsy_shop_url: a.etsyShopUrl,
      p_products: a.products,
      p_monthly_orders: a.monthlyOrders,
      p_message: a.message,
    });
    if (error) {
      console.error("[basvuru]", error.message);
      return { error: applicationErrorMessage(error.message) };
    }
    return { ok: "sent" };
  }

  // Yerel mod: Mağaza sahibi başvurusu varsayılan (ilk) mağazada tutulur.
  const repo = await localRepositoryForPublicApplication(a.kind === "STUDIO_USER" ? "WALLPAPER_POD" : a.businessType);
  if (!repo) return { error: applicationErrorMessage("BASVURU_MAGAZA_YOK") };
  const pending = await repo.list("clientApplications", { where: { status: "PENDING" }, limit: 10_000 });
  if (pending.some((x) => x.email === a.email && x.kind === a.kind)) return { error: applicationErrorMessage("BASVURU_TEKRAR") };
  await repo.insert("clientApplications", [
    {
      kind: a.kind,
      status: "PENDING",
      contactName: a.contactName,
      email: a.email,
      phone: a.phone,
      etsyShopName: a.etsyShopName,
      etsyShopUrl: a.etsyShopUrl,
      products: a.products,
      monthlyOrders: a.monthlyOrders,
      message: a.message,
      decisionNote: null,
      clientId: null,
      reviewedBy: null,
      reviewedAt: null,
    },
  ]);
  return { ok: "sent" };
}

// ───────────────────────────── Sahip / platform yöneticisi: onay / ret ─────────────────────────────

const approveSchema = z.object({
  name: optText(120),
  sendInvite: checkbox,
  makeAdmin: checkbox,
  decisionNote: optText(1000),
});

/**
 * Karar sonrası başvuru “bekleyenler” listesinden düştüğü için formun kendi mesajı
 * kaybolur; sonucu sayfanın üstünde göstermek için adres parametresiyle döneriz.
 */
function backWith(kind: "ok" | "hata", message: string): never {
  redirect(`/admin/basvurular?${kind}=${encodeURIComponent(message)}`);
}

const uuidOrNull = (id: string) => (/^[0-9a-f-]{36}$/i.test(id) ? id : null);

/** Karar verme yetkisi: üretim müşterisi → etkin mağazanın sahibi; mağaza sahibi → platform yöneticisi. */
async function requireDecider(app: { kind: string }) {
  const access = await requireAdmin();
  if (app.kind === "STUDIO_USER" && !(await isPlatformAdmin())) return { access, error: "Mağaza sahibi başvurularını yalnızca platform yöneticisi onaylar." };
  return { access, error: null };
}

export async function approveApplicationAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const user = await requireUser();
  const p = approveSchema.safeParse(formObject(fd));
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const app = await getApplication(id);
  if (!app) return { error: "Başvuru bulunamadı." };
  if (app.status !== "PENDING") return { error: "Bu başvuru zaten karara bağlanmış." };
  const { access, error: denied } = await requireDecider(app);
  if (denied) return { error: denied };
  const decided = { status: "APPROVED" as const, decisionNote: p.data.decisionNote, reviewedBy: uuidOrNull(user.id), reviewedAt: new Date().toISOString() };

  // Mağaza sahibi: hiçbir mağazaya eklenmez; girişte kendi mağazasını kurar.
  if (app.kind === "STUDIO_USER") {
    if (backendMode() !== "supabase") return { error: "Kullanıcı hesabı yalnızca Supabase modunda açılır (yerel mod tek yöneticilidir)." };
    if (!inviteAvailable()) return { error: "Davet için SUPABASE_SERVICE_ROLE_KEY sunucu ortam değişkeni gerekli." };
    let r;
    try {
      r = await grantStudioAccess(app.email, { isAdmin: p.data.makeAdmin, invitedBy: user.id });
      await updateApplication(id, decided);
    } catch (e) {
      return { error: (e as Error).message };
    }
    await audit("platform.application_approve", "client_application", id, { email: app.email, admin: p.data.makeAdmin, emailSent: r.invited });
    revalidatePath("/admin/basvurular");
    backWith(
      "ok",
      r.invited
        ? `Onaylandı: ${app.email} adresine davet gönderildi. Şifresini belirleyip girince kendi mağazasını kuracak.`
        : `Onaylandı: artık kendi mağazasını kurabilir. ${existingAccountNote(app.email, r)}`,
    );
  }

  // Üretim müşterisi: etkin mağazada müşteri kaydı + portal daveti.
  if (backendMode() === "supabase" && app.workspaceId !== access.workspaceId) {
    return { error: "Bu başvuru başka bir mağazaya ait. Sol üstten o mağazaya geçip onaylayın." };
  }
  const repo = await getRepository();
  const draft = clientDraftFromApplication(app);
  const name = p.data.name ?? draft.name;
  if (name.length < 2) return { error: "Müşteri adı en az 2 karakter.", fieldErrors: { name: "Müşteri adı en az 2 karakter." } };
  let clientId: string;
  try {
    const [c] = await repo.insert("figureClients", [{ ...draft, name, active: true, onboardedAt: null }]);
    clientId = c.id;
  } catch (e) {
    return { error: /benzersiz|zaten var/.test((e as Error).message) ? "Bu adla bir müşteri zaten var. Müşteri adını değiştirin." : (e as Error).message };
  }
  await updateApplication(id, { ...decided, clientId });

  let inviteMsg = "";
  let inviteError: string | null = null;
  if (p.data.sendInvite) {
    if (backendMode() !== "supabase") inviteMsg = " Yerel modda portal daveti gönderilmez.";
    else if (!inviteAvailable()) inviteError = "Davet için SUPABASE_SERVICE_ROLE_KEY sunucu ortam değişkeni gerekli.";
    else {
      try {
        const r = await grantPortalAccess(clientId, access.workspaceId, app.email);
        inviteMsg = r.invited ? ` ${app.email} adresine portal daveti gönderildi.` : ` Portal erişimi verildi. ${existingAccountNote(app.email, r)}`;
      } catch (e) {
        inviteError = (e as Error).message;
      }
    }
  }
  await audit("client.application_approve", "client_application", id, { clientId, email: app.email, invite: p.data.sendInvite, inviteError });
  revalidatePath("/admin/basvurular");
  revalidatePath("/clients");
  if (inviteError) backWith("hata", `Müşteri kaydı açıldı ama davet gönderilemedi: ${inviteError} Müşteri sayfasından tekrar deneyin.`);
  backWith("ok", `Onaylandı: “${name}” müşteri kaydı açıldı.${inviteMsg}`);
}

export async function rejectApplicationAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const user = await requireUser();
  const p = z.object({ decisionNote: optText(1000) }).safeParse(formObject(fd));
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const app = await getApplication(id);
  if (!app) return { error: "Başvuru bulunamadı." };
  if (app.status !== "PENDING") return { error: "Bu başvuru zaten karara bağlanmış." };
  const { error: denied } = await requireDecider(app);
  if (denied) return { error: denied };
  try {
    await updateApplication(id, { status: "REJECTED", decisionNote: p.data.decisionNote, reviewedBy: uuidOrNull(user.id), reviewedAt: new Date().toISOString() });
  } catch (e) {
    return { error: (e as Error).message };
  }
  await audit("client.application_reject", "client_application", id, { email: app.email, kind: app.kind });
  revalidatePath("/admin/basvurular");
  backWith("ok", `${app.email} başvurusu reddedildi. Hesap açılmadı.`);
}
