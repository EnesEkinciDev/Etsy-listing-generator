"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit } from "@/lib/data";
import { SHOP_COOKIE, countMyShops, createFirstShop, createShop, listShops } from "@/lib/data/shops";
import { applicationErrorMessage } from "@/lib/domain/client-applications";
import { BUSINESS_TYPES, SKU_PREFIX_RE } from "@/lib/domain/shops";
import type { ActionState } from "./products";

const COOKIE_OPTS = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 };

/** Etkin mağazayı değiştirir. Yalnızca kullanıcının üye olduğu mağazalara geçilebilir. */
export async function switchShopAction(formData: FormData) {
  const id = z.string().min(1).max(64).safeParse(formData.get("shopId"));
  if (!id.success) return;
  const shops = await listShops();
  const target = shops.find((s) => s.id === id.data);
  if (!target) return;
  await audit("shop.switch", "shop", target.id, { to: target.name });
  (await cookies()).set(SHOP_COOKIE, target.id, COOKIE_OPTS);
  revalidatePath("/", "layout");
  // Dönüş adresi yalnızca bilinen sayfalardan olabilir (açık yönlendirme yok).
  redirect(formData.get("next") === "/admin/basvurular" ? "/admin/basvurular" : "/");
}

const newShopSchema = z.object({
  name: z.string().trim().min(2, "Mağaza adı en az 2 karakter olmalı.").max(80),
  businessType: z.enum(BUSINESS_TYPES, { error: "İş modeli seçin." }),
  skuPrefix: z
    .string()
    .trim()
    .toUpperCase()
    .regex(SKU_PREFIX_RE, "SKU ön eki 2–4 büyük harf olmalı (ör. MD)."),
});

export async function createShopAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = newShopSchema.safeParse({
    name: formData.get("name"),
    businessType: formData.get("businessType"),
    skuPrefix: formData.get("skuPrefix"),
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0] ?? "form")] ??= i.message;
    return { error: "Formu kontrol edin.", fieldErrors };
  }
  const existing = await listShops();
  if (existing.some((s) => s.name.toLowerCase() === parsed.data.name.toLowerCase())) return { error: "Bu adla bir mağaza zaten var." };
  let shop;
  try {
    shop = await createShop(parsed.data);
  } catch (e) {
    return { error: `Mağaza oluşturulamadı: ${(e as Error).message}` };
  }
  await audit("shop.create", "shop", shop.id, { name: shop.name, businessType: shop.businessType, skuPrefix: shop.skuPrefix });
  (await cookies()).set(SHOP_COOKIE, shop.id, COOKIE_OPTS);
  revalidatePath("/", "layout");
  redirect("/settings");
}

/**
 * Mağazası olmayan hesabın ilk mağazası (/kurulum). Kişi kendi mağazasının sahibi
 * (OWNER) olur; Etsy/API anahtarlarını kendi Ayarlar → Entegrasyonlar sayfasından girer.
 */
export async function createFirstShopAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = newShopSchema.safeParse({
    name: formData.get("name"),
    businessType: formData.get("businessType"),
    skuPrefix: formData.get("skuPrefix"),
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0] ?? "form")] ??= i.message;
    return { error: "Formu kontrol edin.", fieldErrors };
  }
  if ((await countMyShops()) > 0) redirect("/");
  let id;
  try {
    id = await createFirstShop(parsed.data);
  } catch (e) {
    const m = (e as Error).message;
    return { error: /MAGAZA_IZIN_YOK/.test(m) ? applicationErrorMessage(m) : `Mağaza oluşturulamadı: ${m}` };
  }
  (await cookies()).set(SHOP_COOKIE, id, COOKIE_OPTS);
  await audit("shop.create_first", "shop", id, { name: parsed.data.name, businessType: parsed.data.businessType, skuPrefix: parsed.data.skuPrefix });
  revalidatePath("/", "layout");
  redirect("/");
}
