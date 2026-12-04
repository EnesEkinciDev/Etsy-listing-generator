import { getSessionUser } from "@/lib/auth/session";
import { getRepository, getStorage } from "@/lib/data";

/** Yetkili kullanıcıya orijinal artwork dosyasını değiştirmeden sunar. */
export async function GET(_req: Request, ctx: RouteContext<"/api/artwork/[id]">) {
  if (!(await getSessionUser())) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  const repo = await getRepository();
  const asset = await repo.getArtwork(id);
  if (!asset) return new Response("Not found", { status: 404 });
  const data = await (await getStorage()).get(asset.storagePath);
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": asset.mimeType,
      "Cache-Control": "private, max-age=3600, immutable",
      ETag: `"${asset.sha256}"`,
      "Content-Disposition": `inline; filename="${encodeURIComponent(asset.fileName)}"`,
    },
  });
}
