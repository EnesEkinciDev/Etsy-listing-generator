import { getSessionUser } from "@/lib/auth/session";
import { getRepository } from "@/lib/data";
import { GENERATED_KINDS, renderGenerated, type GeneratedKind } from "@/lib/services/gallery-assets";

/** Galeri teknik kartı / düz önizleme (anında üretilir, saklanmaz). */
export async function GET(_req: Request, ctx: RouteContext<"/api/listings/[productId]/cards/[kind]">) {
  if (!(await getSessionUser())) return new Response("Unauthorized", { status: 401 });
  const { productId, kind } = await ctx.params;
  if (!GENERATED_KINDS.includes(kind as GeneratedKind)) return new Response("Not found", { status: 404 });
  const repo = await getRepository();
  const product = await repo.getProduct(productId);
  if (!product) return new Response("Not found", { status: 404 });
  try {
    const img = await renderGenerated(repo, product, kind as GeneratedKind);
    return new Response(new Uint8Array(img), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=60" } });
  } catch (e) {
    return new Response((e as Error).message, { status: 422 });
  }
}
