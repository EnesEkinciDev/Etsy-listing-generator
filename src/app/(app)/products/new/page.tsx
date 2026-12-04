import { createProductAction } from "@/app/actions/products";
import { ProductForm } from "@/components/products/product-form";
import { Card, PageHeader } from "@/components/ui";
import { getRepository } from "@/lib/data";

export const metadata = { title: "Yeni ürün" };

export default async function NewProductPage() {
  const repo = await getRepository();
  const collections = await repo.listCollections();
  return (
    <div className="max-w-4xl">
      <PageHeader title="Yeni ürün" description="SKU otomatik atanır (VF-0001…). Ölçü ve malzemeler varyasyon sekmesinden eklenir." />
      <Card className="p-6">
        <ProductForm action={createProductAction} collections={collections} submitLabel="Ürünü oluştur" />
      </Card>
    </div>
  );
}
