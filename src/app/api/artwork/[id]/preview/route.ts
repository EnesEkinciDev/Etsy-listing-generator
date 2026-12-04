import sharp from "sharp";
import { getSessionUser } from "@/lib/auth/session";
import { getRepository, getStorage } from "@/lib/data";

/**
 * Editör önizlemesi için küçültülmüş sRGB kopya (oran korunur, kırpma yok).
 * Anında üretilir, saklanmaz; orijinal dosya değişmez.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/artwork/[id]/preview">) {
  if (!(await getSessionUser())) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  const max = Math.min(2400, Math.max(256, Number(new URL(req.url).searchParams.get("max")) || 1600));
  const repo = await getRepository();
  const asset = await repo.getArtwork(id);
  if (!asset) return new Response("Not found", { status: 404 });
  const data = await (await getStorage()).get(asset.storagePath);
  const out = await sharp(data, { limitInputPixels: 2_000_000_000 })
    .toColourspace("srgb")
    .flatten({ background: "#ffffff" })
    .resize({ width: max, height: max, fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer();
  return new Response(new Uint8Array(out), {
    headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=3600, immutable", ETag: `"${asset.sha256}-${max}"`, "X-Source-Sha256": asset.sha256 },
  });
}
