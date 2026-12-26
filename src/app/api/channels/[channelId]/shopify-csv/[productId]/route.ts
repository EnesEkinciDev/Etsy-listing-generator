import { getSessionUser } from "@/lib/auth/session";
import { audit, getRepository } from "@/lib/data";
import { shopifyCsv } from "@/lib/domain/channels";
import { channelProductOf } from "@/lib/services/channel-products";

/** Tek ürünün Shopify içe aktarma CSV'si (taslak durumunda). Hazır olmayan ürün indirilemez. */
export async function GET(_: Request, { params }: RouteContext<"/api/channels/[channelId]/shopify-csv/[productId]">) {
  if (!(await getSessionUser())) return new Response("Unauthorized", { status: 401 });
  const { channelId, productId } = await params;
  const repo = await getRepository();
  const [product, channel] = await Promise.all([repo.getProduct(productId), repo.get("salesChannels", channelId)]);
  if (!product || channel?.kind !== "SHOPIFY") return new Response("Bulunamadı", { status: 404 });
  const p = await channelProductOf(repo, product);
  if (p.problems.length) return new Response(`Ürün hazır değil:\n${p.problems.join("\n")}`, { status: 409, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  await audit("channel.csv_export", "product", productId, { channelId });
  return new Response(shopifyCsv(p, channel), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="shopify-${product.sku}.csv"`, "Cache-Control": "no-store" },
  });
}
