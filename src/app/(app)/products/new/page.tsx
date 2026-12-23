import { createProductAction } from "@/app/actions/products";
import { ProductForm } from "@/components/products/product-form";
import { Card, PageHeader } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { listCategories } from "@/lib/services/channel-products";
import { getActiveShop } from "@/lib/data/shops";
import { sellableTypesFor } from "@/lib/domain/shops";

export const metadata = { title: "Yeni ürün" };

export default async function NewProductPage({ searchParams }: PageProps<"/products/new">) {
  const sp = await searchParams;
  const repo = await getRepository();
  const [collections, shop, categories] = await Promise.all([repo.listCollections(), getActiveShop(), listCategories(repo)]);
  const category = categories.find((c) => c.id === sp.category);
  const figure = shop.businessType === "FIGURE_3D";
  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Yeni ürün"
        description={`${shop.name} · SKU otomatik atanır (${shop.skuPrefix}-0001…). ${figure ? "Boy × bitiş varyasyonları ve maliyetler ürün sayfasından eklenir." : "Ölçü ve malzemeler varyasyon sekmesinden eklenir."}`}
      />
      <Card className="p-6">
        <ProductForm action={createProductAction} collections={collections} productTypes={sellableTypesFor(shop.businessType)}
          categories={categories}
          initialCategoryId={category?.id} submitLabel="Ürünü oluştur" />
      </Card>
    </div>
  );
}
