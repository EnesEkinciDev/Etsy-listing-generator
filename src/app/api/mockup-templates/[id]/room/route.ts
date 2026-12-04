import { getSessionUser } from "@/lib/auth/session";
import { getRepository, getStorage } from "@/lib/data";

/** Şablonun boş oda görseli (yönü düzeltilmiş sRGB JPEG). */
export async function GET(_req: Request, ctx: RouteContext<"/api/mockup-templates/[id]/room">) {
  if (!(await getSessionUser())) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  const repo = await getRepository();
  const t = await repo.get("mockupTemplates", id);
  if (!t?.roomImagePath) return new Response("Not found", { status: 404 });
  const data = await (await getStorage("mockups")).get(t.roomImagePath);
  return new Response(new Uint8Array(data), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600, immutable", ETag: `"${t.roomImageSha256 ?? id}"` },
  });
}
