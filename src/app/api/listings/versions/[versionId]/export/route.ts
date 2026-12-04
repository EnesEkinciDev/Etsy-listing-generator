import { getSessionUser } from "@/lib/auth/session";
import { audit, getRepository, getStorage } from "@/lib/data";
import { GALLERY_SLOT_INFO } from "@/lib/domain/gallery";
import { renderGenerated } from "@/lib/services/gallery-assets";
import { loadListingContext } from "@/lib/services/listing-context";
import { createZip } from "@/lib/zip";

/**
 * Ürün export paketi (ZIP): ilan metni (txt + json), galeri görselleri sırasıyla
 * ve eksik slot raporu. Doğrulaması geçmeyen ilan export edilemez; onaylanmamış
 * sürüm DRAFT olarak adlandırılır. Etsy'ye yükleme kullanıcı tarafından yapılır.
 */
export async function GET(_req: Request, ctx: RouteContext<"/api/listings/versions/[versionId]/export">) {
  if (!(await getSessionUser())) return new Response("Unauthorized", { status: 401 });
  const { versionId } = await ctx.params;
  const repo = await getRepository();
  const v = await repo.get("listingVersions", versionId);
  if (!v) return new Response("Not found", { status: 404 });
  const listing = await repo.get("etsyListings", v.listingId);
  const product = listing ? await repo.getProduct(listing.productId) : null;
  if (!product) return new Response("Not found", { status: 404 });
  if (v.status === "DRAFT") return new Response("Doğrulama hataları olan ilan export edilemez.", { status: 409 });

  const c = await loadListingContext(repo, product);
  const files: { name: string; data: Uint8Array | string }[] = [];
  const missing: string[] = [];
  const mockupStore = await getStorage("mockups");
  let n = 0;
  for (const [k, slot] of c.gallery.entries()) {
    const info = GALLERY_SLOT_INFO[slot.slot];
    if (slot.status === "MISSING") {
      missing.push(`${info.label}: ${slot.note ?? "eksik"}`);
      continue;
    }
    n++;
    const name = `images/${String(n).padStart(2, "0")}_${slot.slot.toLowerCase()}${slot.status === "DRAFT" ? "_DRAFT" : ""}.jpg`;
    if (slot.mockupId) {
      const m = await repo.get("mockupAssets", slot.mockupId);
      if (m) files.push({ name, data: await mockupStore.get(m.storagePath) });
    } else if (slot.generated) {
      files.push({ name, data: await renderGenerated(repo, product, slot.generated, c) });
    }
    files.push({ name: name.replace(/\.jpg$/, ".alt.txt"), data: v.altTexts[k] ?? "" });
  }
  const txt = [
    `TITLE\n${v.title}`,
    `TAGS (${v.tags.length})\n${v.tags.join(", ")}`,
    `DESCRIPTION\n${v.description}`,
    `ATTRIBUTES\n${Object.entries(v.attributes).map(([a, b]) => `${a}: ${b}`).join("\n")}`,
    `CATEGORY\n${v.category ?? ""}`,
    v.personalization ? `PERSONALIZATION\n${v.personalization}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  files.unshift({ name: "listing.txt", data: txt });
  files.unshift({
    name: "listing.json",
    data: JSON.stringify(
      { sku: product.sku, version: v.version, designVersion: v.designVersion, status: v.status, title: v.title, tags: v.tags, description: v.description, primaryKeyword: v.primaryKeyword, secondaryKeywords: v.secondaryKeywords, attributes: v.attributes, category: v.category, altTexts: v.altTexts, pinterest: v.pinterest, gallery: c.gallery },
      null,
      2,
    ),
  });
  files.push({
    name: "README.txt",
    data: [
      `${product.sku} — ilan v${v.version} (${v.status})`,
      "Etsy'ye yükleme elle ve sizin onayınızla yapılır; sistem yayın yapmaz.",
      "Oda görselleri dijital mockup'tır; gerçek kurulum fotoğrafı olarak sunulmamalıdır.",
      missing.length ? `\nEKSİK GALERİ SLOTLARI:\n${missing.map((m) => `- ${m}`).join("\n")}` : "",
    ].join("\n"),
  });
  const zip = createZip(files);
  await audit("listing.export", "listing_version", v.id, { productId: product.id, images: n, missing: missing.length });
  return new Response(new Uint8Array(zip), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${product.sku}_listing_v${v.version}${v.status === "APPROVED" ? "" : "_DRAFT"}.zip"`,
    },
  });
}
