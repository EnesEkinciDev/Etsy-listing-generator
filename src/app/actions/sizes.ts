"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { permissionError, requireAnyModule } from "@/lib/auth/access";
import { audit, getRepository } from "@/lib/data";
import { getActiveShop } from "@/lib/data/shops";
import { isSizeOnlyRule } from "@/lib/domain/client-pricing";
import { figureSizeLabel } from "@/lib/domain/figure-sizes";
import { FIGURE_FINISHES, FINISH_LABELS, PRINT_MATERIALS, type FigureFinish } from "@/lib/domain/figures";
import { checkbox, enumOrNull, formObject, optNumber, optText, zodFieldErrors } from "@/lib/forms";
import type { ActionState } from "./products";

/** Boyutlar ve maliyetleri ekip (Müşteriler veya Ürünler modülü) yönetir; yalnızca 3D figür mağazasında. */
async function guard(): Promise<string | null> {
  await requireAnyModule("clients", "products");
  const shop = await getActiveShop();
  return shop.businessType === "FIGURE_3D" ? null : "Boyut listesi yalnızca 3D figür mağazalarında kullanılır.";
}

function refresh() {
  revalidatePath("/sizes");
  revalidatePath("/clients", "layout");
  revalidatePath("/client-orders");
  revalidatePath("/products", "layout");
  revalidatePath("/portal", "layout");
}

const sizeSchema = z.object({
  heightIn: optNumber({ min: 0.5, max: 120, label: "Boy (inç)" }).refine((v) => v !== null, "Boyu inç olarak girin."),
  label: optText(80),
  active: checkbox,
});

/** Yeni boy ekler ya da var olanı düzenler. Boyutlar silinmez (eski siparişler bağlı); pasife alınır. */
export async function saveFigureSizeAction(sizeId: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  const denied = await guard();
  if (denied) return { error: denied };
  const raw = formObject(fd);
  if (sizeId === null) raw.active = "on";
  const p = sizeSchema.safeParse(raw);
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const h = p.data.heightIn!;
  const repo = await getRepository();
  const sizes = (await repo.listSizes()).filter((s) => s.kind === "FIGURE_HEIGHT");
  const existing = sizeId ? sizes.find((s) => s.id === sizeId) : undefined;
  if (sizeId && !existing) return { error: "Boy bulunamadı." };
  const label = p.data.label ?? figureSizeLabel(h);
  if (sizes.some((s) => s.id !== sizeId && s.label.toLowerCase() === label.toLowerCase()))
    return { error: "Bu etiketle bir boy zaten var.", fieldErrors: { label: "Bu etiket kullanılıyor." } };
  if (sizes.some((s) => s.id !== sizeId && s.active && (s.heightIn ?? s.widthIn) === h))
    return { error: `${h} inç zaten listede.`, fieldErrors: { heightIn: "Bu boy zaten var." } };
  let saved;
  try {
    saved = await repo.saveSize({
      id: sizeId ?? undefined,
      kind: "FIGURE_HEIGHT",
      label,
      widthIn: h,
      heightIn: h,
      verification: "VERIFIED",
      source: existing?.source ?? "Ekip girdi (Boyutlar & maliyet)",
      active: p.data.active,
    });
  } catch (e) {
    return { error: (e as Error).message };
  }
  await audit(sizeId ? "figure.size.update" : "figure.size.create", "product_size", saved.id, { label, heightIn: h, active: saved.active });
  refresh();
  return { ok: sizeId ? "Boy güncellendi." : `${label} eklendi. Şimdi maliyetlerini girin.` };
}

const money = (label: string) => optNumber({ min: 0, max: 100_000, label });
const costSchema = z.object({
  printMaterial: enumOrNull(PRINT_MATERIALS, "Malzeme"),
  materialCost: money("Malzeme"),
  printCost: money("Baskı"),
  prepCost: money("Hazırlık"),
  paintCost: money("Boyama"),
  packagingCost: money("Ambalaj"),
  shippingCost: money("Kargo"),
  otherCost: money("Diğer"),
  printHours: optNumber({ min: 0, max: 1000, label: "Baskı süresi" }),
  note: optText(500),
  clientPrice: money("Müşteri fiyatı"),
});

/**
 * Bir boy × bitiş için maliyet kalemlerini kaydeder. Formda “Müşteri fiyatı” alanı varsa
 * (yalnızca Fiyat yönetimi yetkisi olanlara gösterilir) varsayılan boy fiyatı da güncellenir.
 */
export async function saveSizeCostAction(sizeId: string, finish: FigureFinish, _: ActionState, fd: FormData): Promise<ActionState> {
  const denied = await guard();
  if (denied) return { error: denied };
  if (!FIGURE_FINISHES.includes(finish)) return { error: "Geçersiz bitiş." };
  const p = costSchema.safeParse(formObject(fd));
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const { clientPrice, ...cost } = p.data;
  if (finish === "UNPAINTED") cost.paintCost = null;

  const repo = await getRepository();
  const size = (await repo.listSizes()).find((s) => s.id === sizeId && s.kind === "FIGURE_HEIGHT");
  if (!size) return { error: "Boy bulunamadı." };

  // Fiyat değişikliği: yetki kontrolü maliyet yazılmadan önce.
  const priceSent = fd.has("clientPrice");
  const rules = priceSent ? await repo.list("clientPriceRules", { where: { clientId: null, sizeId, finish }, limit: 100 }) : [];
  const current = rules.find(isSizeOnlyRule) ?? null;
  const priceChange = priceSent && (clientPrice !== null ? current?.unitPrice !== clientPrice || !current.active : current !== null && current.active);
  if (priceChange) {
    const noPerm = await permissionError("price-management");
    if (noPerm) return { error: noPerm };
  }

  const [existing] = await repo.list("figureSizeCosts", { where: { sizeId, finish }, limit: 1 });
  try {
    if (existing) await repo.update("figureSizeCosts", existing.id, cost);
    else await repo.insert("figureSizeCosts", [{ ...cost, sizeId, finish }]);
    if (priceChange) {
      const label = `${size.label} · ${FINISH_LABELS[finish]}`;
      if (clientPrice === null) await repo.update("clientPriceRules", current!.id, { active: false });
      else if (current) await repo.update("clientPriceRules", current.id, { unitPrice: clientPrice, active: true, label });
      else
        await repo.insert("clientPriceRules", [
          { clientId: null, label, sku: null, keyword: null, variationKeyword: null, sizeId, finish, unitPrice: clientPrice, currency: "USD", active: true, note: null },
        ]);
    }
  } catch (e) {
    return { error: (e as Error).message };
  }
  await audit("figure.size.cost", "product_size", sizeId, { finish, fields: Object.keys(cost), clientPrice: priceChange ? clientPrice : undefined });
  refresh();
  return { ok: priceChange ? "Maliyet ve müşteri fiyatı kaydedildi." : "Maliyet kaydedildi." };
}
