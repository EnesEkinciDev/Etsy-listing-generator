import { getSessionUser } from "@/lib/auth/session";
import { getRepository, getStorage } from "@/lib/data";
import { MOCKUP_FORMATS } from "@/lib/domain/mockup-scenes";

/**
 * Mockup dosyası. `?download=1` export içindir: QC'de kritik sorunu olan
 * (QC_FAILED) mockup indirilemez; onaylanmamış olanlar dosya adında DRAFT taşır.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/mockups/[id]">) {
  if (!(await getSessionUser())) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  const repo = await getRepository();
  const m = await repo.get("mockupAssets", id);
  if (!m) return new Response("Not found", { status: 404 });
  const download = new URL(req.url).searchParams.get("download") === "1";
  if (download && m.status === "QC_FAILED") return new Response("Kritik QC sorunu olan mockup export edilemez.", { status: 409 });
  const product = await repo.getProduct(m.productId);
  const data = await (await getStorage("mockups")).get(m.storagePath);
  const name = `${product?.sku ?? "mockup"}_${m.role}_${MOCKUP_FORMATS[m.format] ? `${MOCKUP_FORMATS[m.format].width}x${MOCKUP_FORMATS[m.format].height}` : m.format}${m.status === "APPROVED" ? "" : "_DRAFT"}.jpg`;
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, max-age=3600, immutable",
      ETag: `"${m.sha256 ?? id}"`,
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${name}"`,
      "X-Source-Sha256": m.sourceSha256 ?? "",
    },
  });
}
