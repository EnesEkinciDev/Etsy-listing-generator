"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getMemberAccessForShop } from "@/lib/auth/access";
import { audit, getRepositoryForShop } from "@/lib/data";
import type { Repository } from "@/lib/data/repository";
import { listShops } from "@/lib/data/shops";
import { canUseModule, hasPermission, type MemberAccess } from "@/lib/domain/access";
import { pickSizeRule, type ClientPriceRule } from "@/lib/domain/client-pricing";
import { isPriceKey, marginProblem, SIZE_PRICE_KEYS } from "@/lib/domain/figure-pricing";
import { figureSizeLabel } from "@/lib/domain/figure-sizes";
import { FIGURE_FINISHES, FINISH_LABELS, PRINT_MATERIALS, type FigureFinish } from "@/lib/domain/figures";
import { checkbox, enumOrNull, formObject, optNumber, optText, zodFieldErrors } from "@/lib/forms";
import type { ActionState } from "./products";

/**
 * Boy, maliyet ve fiyatları mağaza ekibi (Müşteriler veya Ürünler modülü) kendi mağazasında,
 * ana panel yetkilisi ise her figür mağazasında düzenler. Mağaza açıkça verilir; yetki o
 * mağazaya göre denetlenir (ana panel yetkisi sahip sayılır, RLS de aynı kuralı uygular).
 */
async function openShop(shopId: string): Promise<{ repo: Repository; access: MemberAccess } | { error: string }> {
  const access = await getMemberAccessForShop(shopId);
  if (!access || !(canUseModule(access, "clients") || canUseModule(access, "products"))) return { error: "Bu mağazanın fiyatlarını düzenleme yetkiniz yok." };
  if (access.role === "VIEWER") return { error: "İzleyici rolü değişiklik yapamaz." };
  const shop = (await listShops()).find((s) => s.id === shopId);
  const repo = await getRepositoryForShop(shopId);
  if (!shop || !repo) return { error: "Mağaza bulunamadı." };
  if (shop.businessType !== "FIGURE_3D") return { error: "Boyut listesi yalnızca 3D figür mağazalarında kullanılır." };
  return { repo, access };
}

function refresh() {
  revalidatePath("/sizes");
  revalidatePath("/ana-panel/fiyatlar");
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
export async function saveFigureSizeAction(shopId: string, sizeId: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await openShop(shopId);
  if ("error" in ctx) return ctx;
  const { repo } = ctx;
  const raw = formObject(fd);
  if (sizeId === null) raw.active = "on";
  const p = sizeSchema.safeParse(raw);
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const h = p.data.heightIn!;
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
      source: existing?.source ?? "Ekip girdi (Fiyat & maliyet)",
      active: p.data.active,
    });
  } catch (e) {
    return { error: (e as Error).message };
  }
  await audit(sizeId ? "figure.size.update" : "figure.size.create", "product_size", saved.id, { label, heightIn: h, active: saved.active }, repo);
  refresh();
  return { ok: sizeId ? "Boy güncellendi." : `${label} eklendi. Şimdi maliyetlerini girin.` };
}

// ───────────────────────────── Fiyat & maliyet tablosu ─────────────────────────────

const amount = z.number("Tutar sayı olmalı.").min(0, "Tutar negatif olamaz.").max(100_000, "Tutar çok büyük.").nullable();
const priceRowsSchema = z
  .array(
    z.object({
      sizeId: z.string().min(1).max(100),
      finish: z.enum(FIGURE_FINISHES),
      // Yalnızca değişen alanlar gelir: başka birinin aynı anda kaydettiği alan ezilmez.
      values: z.partialRecord(z.enum(SIZE_PRICE_KEYS), amount),
    }),
  )
  .max(500);
const marginSchema = z.number("Kâr marjı sayı olmalı.").min(0, "Kâr marjı negatif olamaz.").max(99.99, "Kâr marjı 100'den küçük olmalı.").optional();
export type SizePriceChange = z.input<typeof priceRowsSchema>[number];

/**
 * Tablodaki değişen hücreleri ve verildiyse mağazanın kâr marjını (hedef marj) kaydeder.
 * Satış fiyatı, müşteri fiyatı ve kâr marjı “Fiyat yönetimi” yetkisi ister.
 */
export async function saveSizePricesAction(shopId: string, input: SizePriceChange[], targetMarginPct?: number): Promise<ActionState> {
  const ctx = await openShop(shopId);
  if ("error" in ctx) return ctx;
  const { repo, access } = ctx;
  const p = priceRowsSchema.safeParse(input);
  if (!p.success) return { error: p.error.issues[0].message };
  const m = marginSchema.safeParse(targetMarginPct);
  if (!m.success) return { error: m.error.issues[0].message };
  const rows = p.data;
  const margin = m.data;
  if (rows.length === 0 && margin === undefined) return { error: "Değişiklik yok." };
  if ((margin !== undefined || rows.some((r) => SIZE_PRICE_KEYS.some((k) => isPriceKey(k) && k in r.values))) && !hasPermission(access, "price-management"))
    return { error: "Satış fiyatını, müşteri fiyatını ve kâr marjını değiştirmek için “Fiyat yönetimi” yetkisi gerekir. Mağaza sahibi Yönetim sayfasından verebilir." };

  const [sizes, costs, rules] = await Promise.all([
    repo.listSizes(),
    repo.list("figureSizeCosts", { limit: 10_000 }),
    repo.list("clientPriceRules", { where: { clientId: null }, limit: 10_000 }),
  ]);
  const sizeById = new Map(sizes.filter((s) => s.kind === "FIGURE_HEIGHT").map((s) => [s.id, s]));
  if (rows.some((r) => !sizeById.has(r.sizeId))) return { error: "Boy bulunamadı. Sayfayı yenileyin." };

  if (margin !== undefined) {
    const brand = await repo.getBrandSettings();
    const problem = marginProblem(margin, brand.minMarginPct);
    if (problem) return { error: problem };
    try {
      await repo.updateBrandSettings({ ...brand, targetMarginPct: margin });
    } catch (e) {
      return { error: `Kâr marjı kaydedilemedi: ${(e as Error).message}` };
    }
    await audit("settings.margin", "brand_settings", null, { from: brand.targetMarginPct, to: margin }, repo);
  }

  let saved = 0;
  for (const { sizeId, finish, values } of rows) {
    const label = `${sizeById.get(sizeId)!.label} · ${FINISH_LABELS[finish]}`;
    const { clientPrice, ...cost } = values;
    if (finish === "UNPAINTED") delete cost.paintCost;
    try {
      if (Object.keys(cost).length > 0) {
        const existing = costs.find((c) => c.sizeId === sizeId && c.finish === finish);
        if (existing) await repo.update("figureSizeCosts", existing.id, cost);
        else await repo.insert("figureSizeCosts", [{ ...EMPTY_COST, ...cost, sizeId, finish }]);
      }
      if (clientPrice !== undefined) await saveClientPrice(repo, rules, { sizeId, finish, label, clientPrice });
    } catch (e) {
      const msg = (e as Error).message;
      if (saved > 0 || margin !== undefined) refresh();
      return {
        error: /sale_price|shipping_charged/.test(msg)
          ? "Kaydedilemedi: veritabanı güncellemesi (20261224000002) henüz uygulanmamış."
          : `${label} kaydedilemedi: ${msg}${saved ? ` (${saved} satır kaydedildi)` : ""}`,
      };
    }
    saved++;
    await audit("figure.size.price", "product_size", sizeId, { finish, values }, repo);
  }
  refresh();
  const parts = [margin !== undefined && `Kâr marjı %${margin} olarak kaydedildi.`, saved > 0 && `${saved} satır kaydedildi.`];
  return { ok: parts.filter(Boolean).join(" ") };
}

const EMPTY_COST = {
  printMaterial: null,
  materialCost: null,
  printCost: null,
  prepCost: null,
  paintCost: null,
  packagingCost: null,
  shippingCost: null,
  otherCost: null,
  printHours: null,
  note: null,
} as const;

/** Tüm müşteriler için varsayılan boy fiyatı (client_price_rules). Boş fiyat kuralı pasife alır. */
async function saveClientPrice(
  repo: Repository,
  rules: ClientPriceRule[],
  { sizeId, finish, label, clientPrice }: { sizeId: string; finish: FigureFinish; label: string; clientPrice: number | null },
) {
  const current = pickSizeRule(rules, sizeId, finish);
  if (clientPrice === null) {
    if (current?.active) await repo.update("clientPriceRules", current.id, { active: false });
  } else if (current) await repo.update("clientPriceRules", current.id, { unitPrice: clientPrice, active: true, label });
  else
    await repo.insert("clientPriceRules", [
      { clientId: null, label, sku: null, keyword: null, variationKeyword: null, sizeId, finish, unitPrice: clientPrice, currency: "USD", active: true, note: null },
    ]);
}

// ───────────────────────────── Boy ayrıntısı ─────────────────────────────

const detailSchema = z.object({
  printMaterial: enumOrNull(PRINT_MATERIALS, "Malzeme"),
  printHours: optNumber({ min: 0, max: 1000, label: "Baskı süresi" }),
  note: optText(500),
});

/** Boy × bitiş için bilgi alanları (malzeme türü, süre, not). Tutarlar fiyat tablosundan girilir. */
export async function saveSizeDetailAction(shopId: string, sizeId: string, finish: FigureFinish, _: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await openShop(shopId);
  if ("error" in ctx) return ctx;
  const { repo } = ctx;
  if (!FIGURE_FINISHES.includes(finish)) return { error: "Geçersiz bitiş." };
  const p = detailSchema.safeParse(formObject(fd));
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  if (!(await repo.listSizes()).some((s) => s.id === sizeId && s.kind === "FIGURE_HEIGHT")) return { error: "Boy bulunamadı." };
  const [existing] = await repo.list("figureSizeCosts", { where: { sizeId, finish }, limit: 1 });
  try {
    if (existing) await repo.update("figureSizeCosts", existing.id, p.data);
    else await repo.insert("figureSizeCosts", [{ ...EMPTY_COST, ...p.data, sizeId, finish }]);
  } catch (e) {
    return { error: (e as Error).message };
  }
  await audit("figure.size.detail", "product_size", sizeId, { finish, ...p.data }, repo);
  refresh();
  return { ok: "Ayrıntılar kaydedildi." };
}
