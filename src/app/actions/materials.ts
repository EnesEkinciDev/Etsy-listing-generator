"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAnyModule } from "@/lib/auth/access";
import { audit, getRepository } from "@/lib/data";
import { getActiveShop } from "@/lib/data/shops";
import { MATERIAL_CATEGORIES, MATERIAL_UNITS } from "@/lib/domain/figure-materials";
import { FIGURE_FINISHES, type FigureFinish } from "@/lib/domain/figures";
import { checkbox, formObject, optNumber, optText, reqText, zodFieldErrors } from "@/lib/forms";
import type { ActionState } from "./products";

/** Malzemeler ve kullanımları ekip (Müşteriler veya Ürünler modülü) yönetir; yalnızca 3D figür mağazasında. */
async function guard(): Promise<string | null> {
  await requireAnyModule("clients", "products");
  const shop = await getActiveShop();
  return shop.businessType === "FIGURE_3D" ? null : "Malzeme listesi yalnızca 3D figür mağazalarında kullanılır.";
}

function refresh() {
  revalidatePath("/materials");
  revalidatePath("/sizes");
}

const materialSchema = z.object({
  name: reqText("Malzeme adı", 120).refine((v) => v.length >= 2, "Malzeme adı en az 2 karakter."),
  category: z.enum(MATERIAL_CATEGORIES, { error: "Tür seçin." }),
  unit: z.enum(MATERIAL_UNITS, { error: "Birim seçin." }),
  packSize: optNumber({ min: 0.001, max: 1_000_000, label: "Paket içeriği" }),
  packPrice: optNumber({ min: 0, max: 1_000_000, label: "Paket fiyatı" }),
  supplier: optText(120),
  note: optText(500),
  active: checkbox,
});

/** Malzeme ekler / düzenler. Fiyat boşsa “bilinmiyor” kalır; o malzemeyi kullanan boyların maliyeti eksik görünür. */
export async function saveFigureMaterialAction(id: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  const denied = await guard();
  if (denied) return { error: denied };
  const raw = formObject(fd);
  if (id === null) raw.active = "on";
  const p = materialSchema.safeParse(raw);
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const repo = await getRepository();
  let saved;
  try {
    if (id) {
      if (!(await repo.get("figureMaterials", id))) return { error: "Malzeme bulunamadı." };
      saved = await repo.update("figureMaterials", id, p.data);
    } else [saved] = await repo.insert("figureMaterials", [{ ...p.data, currency: "USD" }]);
  } catch (e) {
    const msg = (e as Error).message;
    return { error: /benzersiz|unique|duplicate/i.test(msg) ? "Bu adla bir malzeme zaten var." : msg };
  }
  await audit(id ? "figure.material.update" : "figure.material.create", "figure_material", saved.id, {
    name: saved.name,
    packSize: saved.packSize,
    packPrice: saved.packPrice,
  });
  refresh();
  return { ok: id ? "Malzeme güncellendi." : `${saved.name} eklendi.` };
}

/** Kullanılmayan malzemeyi siler; boylarda kullanılıyorsa silmez (pasife alınmalı). */
export async function deleteFigureMaterialAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  void fd;
  const denied = await guard();
  if (denied) return { error: denied };
  const repo = await getRepository();
  const m = await repo.get("figureMaterials", id);
  if (!m) return { error: "Malzeme bulunamadı." };
  const used = await repo.list("figureMaterialUsage", { where: { materialId: id }, limit: 1 });
  if (used.length) return { error: "Bu malzeme bazı boylarda kullanılıyor. Silmek yerine pasife alın ya da önce boylardan kaldırın." };
  await repo.remove("figureMaterials", id);
  await audit("figure.material.delete", "figure_material", id, { name: m.name });
  refresh();
  return { ok: "Silindi." };
}

const usageSchema = z.object({
  materialId: z.uuid({ error: "Malzeme seçin." }),
  quantity: optNumber({ min: 0.001, max: 1_000_000, label: "Miktar" }).refine((v) => v !== null, "Miktarı girin."),
});

/** Bir boy × bitişe malzeme kullanımı ekler; aynı malzeme zaten varsa miktarını günceller. */
export async function saveMaterialUsageAction(sizeId: string, finish: FigureFinish, _: ActionState, fd: FormData): Promise<ActionState> {
  const denied = await guard();
  if (denied) return { error: denied };
  if (!FIGURE_FINISHES.includes(finish)) return { error: "Geçersiz bitiş." };
  const p = usageSchema.safeParse(formObject(fd));
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const repo = await getRepository();
  const [size, material] = await Promise.all([
    repo.listSizes().then((all) => all.find((s) => s.id === sizeId && s.kind === "FIGURE_HEIGHT")),
    repo.get("figureMaterials", p.data.materialId),
  ]);
  if (!size) return { error: "Boy bulunamadı." };
  if (!material) return { error: "Malzeme bulunamadı." };
  const [existing] = await repo.list("figureMaterialUsage", { where: { sizeId, finish, materialId: material.id }, limit: 1 });
  try {
    if (existing) await repo.update("figureMaterialUsage", existing.id, { quantity: p.data.quantity! });
    else await repo.insert("figureMaterialUsage", [{ sizeId, finish, materialId: material.id, quantity: p.data.quantity! }]);
  } catch (e) {
    return { error: (e as Error).message };
  }
  await audit("figure.size.material_usage", "product_size", sizeId, { finish, material: material.name, quantity: p.data.quantity });
  refresh();
  return { ok: existing ? `${material.name} miktarı güncellendi.` : `${material.name} eklendi.` };
}

export async function removeMaterialUsageAction(usageId: string): Promise<void> {
  if (await guard()) return;
  const repo = await getRepository();
  const u = await repo.get("figureMaterialUsage", usageId);
  if (!u) return;
  await repo.remove("figureMaterialUsage", usageId);
  await audit("figure.size.material_usage_remove", "product_size", u.sizeId, { finish: u.finish, materialId: u.materialId });
  refresh();
}
