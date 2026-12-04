import { getSessionUser } from "@/lib/auth/session";
import { getRepository, getStorage } from "@/lib/data";
import { renderRepeatPreview } from "@/lib/services/print-qc";

/**
 * Seamless tekrar önizlemesi (2×2 / 3×3). Türev görüntü anında üretilir,
 * saklanmaz; orijinal dosya değişmez.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/artwork/[id]/repeat">) {
  if (!(await getSessionUser())) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  const n = new URL(req.url).searchParams.get("n") === "3" ? 3 : 2;
  const repo = await getRepository();
  const asset = await repo.getArtwork(id);
  if (!asset) return new Response("Not found", { status: 404 });
  const product = await repo.getProduct(asset.productId);
  if (!product) return new Response("Not found", { status: 404 });
  if (product.productType === "WALLPAPER_MURAL") return new Response("Mural ürünlerde tekrar önizlemesi yapılmaz.", { status: 400 });
  try {
    const data = await (await getStorage()).get(asset.storagePath);
    const out = await renderRepeatPreview(data, n, product.repeatType, n === 3 ? 300 : 420);
    return new Response(new Uint8Array(out), {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=600", "X-Source-Sha256": asset.sha256 },
    });
  } catch (e) {
    return new Response(`Önizleme üretilemedi: ${(e as Error).message}`, { status: 422 });
  }
}
