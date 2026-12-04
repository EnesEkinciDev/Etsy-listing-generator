import { getSessionUser } from "@/lib/auth/session";
import { getRepository, getStorage } from "@/lib/data";
import { rectifyMockup } from "@/lib/services/mockup-render";

/** Mockup'taki duvarın ters perspektifle düzleştirilmiş hali (kaynakla karşılaştırma). Saklanmaz. */
export async function GET(_req: Request, ctx: RouteContext<"/api/mockups/[id]/rectified">) {
  if (!(await getSessionUser())) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  const repo = await getRepository();
  const m = await repo.get("mockupAssets", id);
  if (!m) return new Response("Not found", { status: 404 });
  const job = await repo.get("mockupJobs", m.mockupJobId);
  const quad = job?.params.outputQuad;
  if (!job || !quad) return new Response("Geometri kaydı yok.", { status: 422 });
  const data = await (await getStorage("mockups")).get(m.storagePath);
  const out = await rectifyMockup(data, quad, { widthIn: job.params.template.wallWidthIn, heightIn: job.params.template.wallHeightIn });
  return new Response(new Uint8Array(out), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600" } });
}
