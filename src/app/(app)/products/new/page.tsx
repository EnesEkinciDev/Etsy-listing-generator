import { createProductAction } from "@/app/actions/products";
import { ProductForm } from "@/components/products/product-form";
import { Card, PageHeader } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { getActiveShop } from "@/lib/data/shops";
import { productTypesFor } from "@/lib/domain/shops";

export const metadata = { title: "Yeni ürün" };

export default async function NewProductPage() {
  const repo = await getRepository();
  const [collections, shop] = await Promise.all([repo.listCollections(), getActiveShop()]);
  const figure = shop.businessType === "FIGURE_3D";
  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Yeni ürün"
        description={`${shop.name} · SKU otomatik atanır (${shop.skuPrefix}-0001…). ${figure ? "Boy × bitiş varyasyonları ve maliyetler ürün sayfasından eklenir." : "Ölçü ve malzemeler varyasyon sekmesinden eklenir."}`}
      />
      <Card className="p-6">
        <ProductForm action={createProductAction} collections={collections} productTypes={productTypesFor(shop.businessType)} submitLabel="Ürünü oluştur" />
      </Card>
    </div>
  );
}
