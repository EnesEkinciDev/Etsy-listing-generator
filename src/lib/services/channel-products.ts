import "server-only";
import type { Repository } from "@/lib/data/repository";
import { shortTitle, productProblems, type ChannelProduct, type ChannelVariant } from "@/lib/domain/channels";
import { FINISH_LABELS_EN } from "@/lib/domain/figures";
import { generalTextProblems, variantOptions, type ProductCategory } from "@/lib/domain/product-categories";
import { findUnverifiedClaims } from "@/lib/domain/readiness";
import { isFigureType } from "@/lib/domain/shops";
import type { Product } from "@/lib/domain/types";
import { figureReadiness } from "./figures";

/** Çeşitler, ada göre. Migration uygulanmamış veritabanında boş liste (ürün ekleme sayfası çalışmaya devam eder). */
export async function listCategories(repo: Repository): Promise<ProductCategory[]> {
  const rows = await repo.list("productCategories").catch(() => []);
  return rows.filter((c) => c.active).sort((a, b) => a.name.localeCompare(b.name, "tr"));
}

type Draft = Omit<ChannelProduct, "problems" | "sku" | "vendor">;

/** Figür: boy × bitiş; metin İlan sekmesindeki güncel taslaktan. */
async function fromFigure(repo: Repository, product: Product): Promise<{ draft: Draft; problems: string[] }> {
  const d = await figureReadiness(repo, product);
  const size = new Map(d.sizes.map((s) => [s.id, s]));
  const cost = new Map(d.pricing.map((r) => [r.variantId, r.unitCost.total]));
  const active = d.variants.filter((v) => v.active).sort((a, b) => (size.get(a.sizeId)?.heightIn ?? 0) - (size.get(b.sizeId)?.heightIn ?? 0) || b.finish.localeCompare(a.finish));
  const problems: string[] = [];
  if (!d.listing) problems.push("Önce Figür bilgisi sekmesini kaydedin.");
  const unverified = [...new Set(active.map((v) => size.get(v.sizeId)).filter((s) => s && s.verification !== "VERIFIED").map((s) => s!.label))];
  if (unverified.length) problems.push(`Doğrulanmamış boylar: ${unverified.join(", ")}.`);
  return {
    problems,
    draft: {
      title: d.listing ? shortTitle(d.listing.title) : "",
      seoTitle: d.listing?.title ?? "",
      description: d.listing?.description ?? "",
      tags: d.listing?.tags ?? [],
      productType: "3D Printed Figure",
      options: ["Size", "Finish"],
      variants: active.map((v) => ({
        values: [size.get(v.sizeId)?.label ?? "", FINISH_LABELS_EN[v.finish]],
        price: v.price,
        unitCost: cost.get(v.id) ?? null,
        shippingCost: v.shippingCost,
        shippingCharged: v.shippingCharged,
      })),
      etsyDiscount: (d.settings.activeSalePct ?? 0) / 100,
    },
  };
}

/** Duvar kâğıdı: ölçü × malzeme; metin yalnızca güncel tasarımın ONAYLI ilan sürümünden. */
async function fromWallpaper(repo: Repository, product: Product): Promise<{ draft: Draft; problems: string[] }> {
  const [variants, materials, sizes, listings] = await Promise.all([
    repo.listVariants(product.id),
    repo.listMaterials(),
    repo.listSizes(),
    repo.list("etsyListings", { where: { productId: product.id }, limit: 1 }),
  ]);
  const versions = listings[0] ? await repo.list("listingVersions", { where: { listingId: listings[0].id, status: "APPROVED" }, limit: 50 }) : [];
  const text = versions.find((v) => v.designVersion === product.designVersion);
  const problems: string[] = [];
  if (!text) problems.push("Bu tasarım sürümü için onaylı ilan metni yok (Etsy ilanları sayfası).");
  const active = variants.filter((v) => v.active);
  const mat = new Map(materials.map((m) => [m.id, m]));
  const size = new Map(sizes.map((s) => [s.id, s]));
  const unverified = [
    ...new Set(active.flatMap((v) => [mat.get(v.materialId), size.get(v.sizeId)].flatMap((x) => (x && x.verification !== "VERIFIED" ? ["name" in x ? x.name : x.label] : [])))),
  ];
  if (unverified.length) problems.push(`Doğrulanmamış malzeme veya ölçü: ${unverified.join(", ")}.`);
  return {
    problems,
    draft: {
      title: text ? shortTitle(text.title) : "",
      seoTitle: text?.title ?? "",
      description: text?.description ?? "",
      tags: text?.tags ?? [],
      productType: product.productType === "WALLPAPER_MURAL" ? "Wall Mural" : product.productType === "SAMPLE" ? "Wallpaper Sample" : "Wallpaper",
      options: ["Size", "Material"],
      variants: active.map((v) => ({
        values: [size.get(v.sizeId)?.label ?? "", mat.get(v.materialId)?.name ?? ""],
        price: v.price,
        unitCost: v.productionCost,
        shippingCost: v.shippingCost,
        shippingCharged: 0,
      })),
      etsyDiscount: 0,
    },
  };
}

async function fromGeneral(repo: Repository, product: Product): Promise<{ draft: Draft; problems: string[] }> {
  const [specs, rows] = await Promise.all([repo.list("generalSpecs", { where: { productId: product.id }, limit: 1 }), repo.list("generalVariants", { where: { productId: product.id } })]);
  const spec = specs[0] ?? null;
  const category = spec ? await repo.get("productCategories", spec.categoryId) : null;
  const options = category?.optionNames ?? [];
  const variants: ChannelVariant[] = rows
    .filter((v) => v.active)
    .reverse()
    .map((v) => ({ values: variantOptions(v).slice(0, options.length), price: v.price, unitCost: v.unitCost, shippingCost: v.shippingCost, shippingCharged: v.shippingCharged }));
  return {
    problems: spec ? generalTextProblems(spec) : ["Ürün bilgisi girilmedi."],
    draft: {
      title: spec?.title ? shortTitle(spec.title) : "",
      seoTitle: spec?.title ?? "",
      description: spec?.description ?? "",
      tags: spec?.tags ?? [],
      productType: category?.nameEn ?? "",
      options,
      variants,
      etsyDiscount: 0,
    },
  };
}

/** Ürünün bütün kanallarda kullanılan ortak biçimi ve göndermeyi engelleyen sorunlar. */
export async function channelProductOf(repo: Repository, product: Product): Promise<ChannelProduct> {
  const [{ draft, problems }, brand] = await Promise.all([
    product.productType === "GENERAL" ? fromGeneral(repo, product) : isFigureType(product.productType) ? fromFigure(repo, product) : fromWallpaper(repo, product),
    repo.getBrandSettings(),
  ]);
  const p = { ...draft, sku: product.sku, vendor: brand.brandName };
  const claims = findUnverifiedClaims(`${p.seoTitle}\n${p.description}\n${p.tags.join("\n")}`, []);
  // Onaylı duvar kâğıdı ilanı belgeyle doğrulanmış iddia içerebilir; ilan onayı onu zaten denetler.
  const checkClaims = isFigureType(product.productType) && claims.length ? [`Doğrulanmamış iddialar: ${claims.join(", ")}`] : [];
  const demo = product.origin === "DEMO" ? ["Demo ürün kanala gönderilemez."] : [];
  return { ...p, problems: [...new Set([...demo, ...problems, ...productProblems(p), ...checkClaims])] };
}
