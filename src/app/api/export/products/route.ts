import { getSessionUser } from "@/lib/auth/session";
import { toCsv } from "@/lib/csv";
import { getRepository } from "@/lib/data";

export async function GET(req: Request) {
  if (!(await getSessionUser())) return new Response("Unauthorized", { status: 401 });
  const url = new URL(req.url);
  const repo = await getRepository();
  const products = await repo.listProducts({ search: url.searchParams.get("q") ?? undefined, includeDemo: url.searchParams.get("demo") === "1" });
  const csv = toCsv([
    ["sku", "name", "product_type", "status", "design_version", "repeat_type", "repeat_width_in", "repeat_height_in", "primary_keyword", "target_room", "design_style", "etsy_listing_id", "opportunity_score", "data_confidence", "qc_status", "origin", "updated_at"],
    ...products.map((p) => [p.sku, p.name, p.productType, p.status, p.designVersion, p.repeatType, p.repeatWidthIn, p.repeatHeightIn, p.primaryKeyword, p.targetRoom, p.designStyle, p.etsyListingId, p.opportunityScore, p.dataConfidence, p.qcStatus, p.origin, p.updatedAt]),
  ]);
  return new Response(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="vesper-fern-products-${new Date().toISOString().slice(0, 10)}.csv"` },
  });
}
