"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAnyModule } from "@/lib/auth/access";
import { audit, getRepository } from "@/lib/data";
import { CATEGORY_TEMPLATES, combineOptions, MAX_OPTIONS, optionProblem } from "@/lib/domain/product-categories";
import { checkbox, firstIssue, formObject, list, optNumber, optText, reqText, zodFieldErrors } from "@/lib/forms";
import type { ActionState } from "./products";

const optionNames = list(MAX_OPTIONS).refine((v) => new Set(v.map((x) => x.toLowerCase())).size === v.length, "Seçenek adları farklı olmalı.");
const categorySchema = z.object({
  name: reqText("Çeşit adı", 80).refine((v) => v.length >= 2, "Çeşit adı en az 2 karakter olmalı."),
  nameEn: reqText("İngilizce ad", 80).refine((v) => v.length >= 2, "İngilizce ad en az 2 karakter olmalı."),
  optionNames,
});

const dbError = (e: unknown) => {
  const m = (e as Error).message;
  if (/schema cache|does not exist/.test(m)) return "Veritabanı güncellemesi (20261224000001) henüz uygulanmamış.";
  return /benzersiz|duplicate|unique/i.test(m) ? "Bu kayıt zaten var." : m;
};

async function insertCategory(v: z.infer<typeof categorySchema>): Promise<ActionState> {
  const repo = await getRepository();
  try {
    const [c] = await repo.insert("productCategories", [{ ...v, active: true }]);
    await audit("category.create", "product_category", c.id, { name: c.name, optionNames: c.optionNames });
  } catch (e) {
    return { error: dbError(e) };
  }
  revalidatePath("/product-categories");
  return { ok: `“${v.name}” eklendi.` };
}

export async function createCategoryAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("products");
  const p = categorySchema.safeParse(formObject(fd));
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  return insertCategory(p.data);
}

export async function addTemplateCategoryAction(key: string, _: ActionState, _fd: FormData): Promise<ActionState> {
  void _fd;
  await requireAnyModule("products");
  const t = CATEGORY_TEMPLATES.find((x) => x.key === key);
  if (!t) return { error: "Hazır çeşit bulunamadı." };
  return insertCategory({ name: t.name, nameEn: t.nameEn, optionNames: t.optionNames });
}

export async function updateCategoryAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("products");
  const p = categorySchema.extend({ active: checkbox }).safeParse(formObject(fd));
  if (!p.success) return { error: "Formu kontrol edin.", fieldErrors: zodFieldErrors(p.error) };
  const repo = await getRepository();
  try {
    const c = await repo.get("productCategories", id);
    if (!c) return { error: "Çeşit bulunamadı." };
    // Seçenek sayısı değişirse mevcut varyasyonların değerleri yanlış sütuna kayar.
    if (c.optionNames.length !== p.data.optionNames.length && (await repo.list("generalSpecs", { where: { categoryId: id }, limit: 1 })).length)
      return { error: "Bu çeşitte ürün var; seçenek sayısı değiştirilemez (adlarını değiştirebilirsiniz)." };
    await repo.update("productCategories", id, p.data);
    await audit("category.update", "product_category", id, { name: p.data.name, active: p.data.active });
  } catch (e) {
    return { error: dbError(e) };
  }
  revalidatePath("/product-categories");
  return { ok: "Kaydedildi." };
}

async function generalContext(productId: string) {
  const repo = await getRepository();
  const product = await repo.getProduct(productId);
  if (!product || product.productType !== "GENERAL") return { error: "Bu işlem yalnızca diğer çeşitlerdeki ürünler içindir." } as const;
  const [spec] = await repo.list("generalSpecs", { where: { productId }, limit: 1 });
  const category = spec ? await repo.get("productCategories", spec.categoryId) : null;
  if (!spec || !category) return { error: "Ürünün çeşidi bulunamadı." } as const;
  return { repo, spec, category, error: null } as const;
}

const specSchema = z.object({ title: optText(200), description: optText(10_000), tags: list(20), materials: optText(300) });

export async function saveGeneralSpecAction(productId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("products", "listings");
  const p = specSchema.safeParse(formObject(fd));
  if (!p.success) return { error: firstIssue(p.error) };
  if (p.data.tags.length > 13) return { error: "En fazla 13 etiket girilebilir." };
  const ctx = await generalContext(productId);
  if (ctx.error !== null) return { error: ctx.error };
  await ctx.repo.update("generalSpecs", ctx.spec.id, p.data);
  await audit("general.spec.update", "product", productId, { fields: Object.keys(p.data) });
  revalidatePath(`/products/${productId}`);
  return { ok: "Kaydedildi." };
}

const money = (label: string) => optNumber({ min: 0, max: 100_000, label });
const variantSchema = z.object({
  unitCost: money("Birim maliyet"),
  shippingCost: money("Kargo maliyeti"),
  shippingCharged: money("Alıcıdan alınan kargo"),
  price: money("Fiyat"),
  costSource: optText(200),
});
const optionList = list(50);

/** Virgülle ayrılmış değerlerin tüm birleşimlerini ekler; zaten olanlar atlanır, üzerine yazılmaz. */
export async function addGeneralVariantsAction(productId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("products");
  const raw = formObject(fd);
  const p = variantSchema.safeParse(raw);
  if (!p.success) return { error: firstIssue(p.error) };
  const ctx = await generalContext(productId);
  if (ctx.error !== null) return { error: ctx.error };
  const lists: string[][] = [];
  for (const [i, name] of ctx.category.optionNames.entries()) {
    const l = optionList.safeParse(raw[`option${i + 1}`]);
    if (!l.success) return { error: firstIssue(l.error) };
    const values = [...new Set(l.data)];
    if (!values.length) return { error: `“${name}” için en az bir değer girin.` };
    lists.push(values);
  }
  const combos = combineOptions(lists).map((c) => [c[0] ?? "", c[1] ?? "", c[2] ?? ""]);
  if (combos.length > 200) return { error: `${combos.length} birleşim oluşuyor; tek seferde en fazla 200 eklenebilir.` };
  const current = await ctx.repo.list("generalVariants", { where: { productId } });
  const key = (o: string[]) => o.join("\u0000").toLowerCase();
  const have = new Set(current.map((v) => key([v.option1, v.option2, v.option3])));
  const fresh = combos.filter((c) => !have.has(key(c)));
  if (!fresh.length) return { error: "Bu varyasyonların hepsi zaten var." };
  try {
    // Liste en yeni önce sıralanır; girilen sıra korunsun diye ters eklenir.
    await ctx.repo.insert("generalVariants", fresh.reverse().map(([option1, option2, option3]) => ({ ...p.data, productId, option1, option2, option3, currency: "USD", active: true })));
  } catch (e) {
    return { error: dbError(e) };
  }
  await audit("general.variant.create", "product", productId, { count: fresh.length });
  revalidatePath(`/products/${productId}`);
  return { ok: `${fresh.length} varyasyon eklendi${combos.length > fresh.length ? `, ${combos.length - fresh.length} tanesi zaten vardı` : ""}.` };
}

export async function updateGeneralVariantAction(productId: string, variantId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAnyModule("products");
  const raw = formObject(fd);
  const p = variantSchema.extend({ option1: optText(100), option2: optText(100), option3: optText(100), active: checkbox }).safeParse(raw);
  if (!p.success) return { error: firstIssue(p.error) };
  const ctx = await generalContext(productId);
  if (ctx.error !== null) return { error: ctx.error };
  const v = await ctx.repo.get("generalVariants", variantId);
  if (!v || v.productId !== productId) return { error: "Varyasyon bulunamadı." };
  const row = { ...p.data, option1: p.data.option1 ?? "", option2: p.data.option2 ?? "", option3: p.data.option3 ?? "" };
  const problem = optionProblem(ctx.category.optionNames, [row.option1, row.option2, row.option3]);
  if (problem) return { error: problem };
  try {
    await ctx.repo.update("generalVariants", variantId, row);
  } catch (e) {
    return { error: dbError(e) };
  }
  await audit("general.variant.update", "product", productId, { variantId });
  revalidatePath(`/products/${productId}`);
  return { ok: "Varyasyon kaydedildi." };
}

export async function deleteGeneralVariantAction(productId: string, variantId: string): Promise<void> {
  await requireAnyModule("products");
  const ctx = await generalContext(productId);
  if (ctx.error !== null) return;
  const v = await ctx.repo.get("generalVariants", variantId);
  if (!v || v.productId !== productId) return;
  await ctx.repo.remove("generalVariants", variantId);
  await audit("general.variant.delete", "product", productId, { variantId });
  revalidatePath(`/products/${productId}`);
}
