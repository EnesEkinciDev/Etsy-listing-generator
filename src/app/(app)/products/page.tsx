import Link from "next/link";
import { OriginBadge, QcBadge, StatusBadge, STATUS_LABELS } from "@/components/badges";
import { Button, Card, EmptyState, Input, LinkButton, PageHeader, Select } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { getActiveShop } from "@/lib/data/shops";
import { sellableTypesFor } from "@/lib/domain/shops";
import { LIFECYCLE_STATUSES, PRODUCT_TYPE_LABELS, PRODUCT_TYPES, type LifecycleStatus, type ProductType } from "@/lib/domain/types";

export const metadata = { title: "Ürünler" };

export default async function ProductsPage({ searchParams }: PageProps<"/products">) {
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" && sp[k] ? (sp[k] as string) : undefined);
  const status = LIFECYCLE_STATUSES.includes(str("status") as LifecycleStatus) ? (str("status") as LifecycleStatus) : undefined;
  const productType = PRODUCT_TYPES.includes(str("type") as ProductType) ? (str("type") as ProductType) : undefined;
  const sort = (["updated", "name", "score", "sku"] as const).find((s) => s === str("sort")) ?? "updated";
  const repo = await getRepository();
  const shopTypes = sellableTypesFor((await getActiveShop()).businessType);
  const [products, collections] = await Promise.all([
    repo.listProducts({ search: str("q"), status, productType, collectionId: str("collection"), sort, includeDemo: str("demo") === "1" }),
    repo.listCollections(),
  ]);
  const collectionName = new Map(collections.map((c) => [c.id, c.name]));
  const csvHref = `/api/export/products?${new URLSearchParams(Object.entries(sp).filter(([, v]) => typeof v === "string") as [string, string][]).toString()}`;

  return (
    <div>
      <PageHeader
        title="Ürünler"
        description="Her ürünün tek kartı: varyasyonlar, maliyet ve fiyat, dosyalar, ilan ve durum. Diğer bölümler (tasarım, mockup, ilan, Pinterest) hep buradaki ürüne bağlanır."
        action={
          <div className="flex gap-2">
            <LinkButton variant="secondary" href={csvHref}>
              CSV dışa aktar
            </LinkButton>
            <LinkButton href="/products/new">Yeni ürün</LinkButton>
          </div>
        }
      />
      <Card>
        <form className="flex flex-wrap items-end gap-3 border-b border-line p-4" role="search">
          <Input name="q" placeholder="Ad, SKU, keyword, stil…" defaultValue={str("q")} className="max-w-xs" aria-label="Ara" />
          <Select name="status" defaultValue={status ?? ""} className="max-w-[12rem]" aria-label="Durum">
            <option value="">Tüm durumlar</option>
            {LIFECYCLE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
          <Select name="type" defaultValue={productType ?? ""} className="max-w-[12rem]" aria-label="Ürün tipi">
            <option value="">Tüm tipler</option>
            {shopTypes.map((t) => (
              <option key={t} value={t}>
                {PRODUCT_TYPE_LABELS[t]}
              </option>
            ))}
          </Select>
          <Select name="collection" defaultValue={str("collection") ?? ""} className="max-w-[12rem]" aria-label="Koleksiyon">
            <option value="">Tüm koleksiyonlar</option>
            {collections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Select name="sort" defaultValue={sort} className="max-w-[10rem]" aria-label="Sırala">
            <option value="updated">Son güncellenen</option>
            <option value="name">Ada göre</option>
            <option value="sku">SKU</option>
            <option value="score">Fırsat skoru</option>
          </Select>
          <Button variant="secondary" type="submit">
            Filtrele
          </Button>
        </form>
        {products.length === 0 ? (
          <EmptyState title="Ürün bulunamadı" action={<LinkButton href="/products/new">İlk ürünü oluştur</LinkButton>}>
            Filtreleri temizleyin veya yeni bir ürün ekleyin.
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-ivory-2 text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-2.5">SKU</th>
                  <th className="px-4 py-2.5">Ürün</th>
                  <th className="px-4 py-2.5">Tip</th>
                  <th className="px-4 py-2.5">Koleksiyon</th>
                  <th className="px-4 py-2.5">Keyword</th>
                  <th className="px-4 py-2.5">Skor / güven</th>
                  <th className="px-4 py-2.5">Durum</th>
                  <th className="px-4 py-2.5">QC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {products.map((p) => (
                  <tr key={p.id} className="hover:bg-ivory-2">
                    <td className="px-4 py-2.5 font-mono text-xs">{p.sku}</td>
                    <td className="px-4 py-2.5">
                      <Link href={`/products/${p.id}`} className="font-medium hover:text-teal">
                        {p.name}
                      </Link>{" "}
                      <OriginBadge origin={p.origin} />
                      <span className="ml-1 text-xs text-muted">v{p.designVersion}</span>
                    </td>
                    <td className="px-4 py-2.5">{PRODUCT_TYPE_LABELS[p.productType]}</td>
                    <td className="px-4 py-2.5">{p.collectionId ? collectionName.get(p.collectionId) : "—"}</td>
                    <td className="px-4 py-2.5">{p.primaryKeyword ?? "—"}</td>
                    <td className="px-4 py-2.5">{p.opportunityScore === null ? "Skorlanmadı" : `${p.opportunityScore} / ${p.dataConfidence ?? "?"}`}</td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={p.status} />
                    </td>
                    <td className="px-4 py-2.5">
                      <QcBadge status={p.qcStatus} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
