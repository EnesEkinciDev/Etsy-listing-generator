import { addTemplateCategoryAction, createCategoryAction, updateCategoryAction } from "@/app/actions/product-categories";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Card, CardHeader, EmptyState, Field, Input, LinkButton, PageHeader } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { getActiveShop } from "@/lib/data/shops";
import { CATEGORY_TEMPLATES, type ProductCategory } from "@/lib/domain/product-categories";
import { PRODUCT_TYPE_LABELS } from "@/lib/domain/types";
import { productTypesFor } from "@/lib/domain/shops";

export const metadata = { title: "Ürün çeşitleri" };

function Fields({ c, id }: { c?: ProductCategory; id: string }) {
  return (
    <>
      <Field label="Çeşit adı" htmlFor={`name-${id}`} hint="Panelde görünür.">
        <Input id={`name-${id}`} name="name" required maxLength={80} defaultValue={c?.name} placeholder="Kitap ayracı" />
      </Field>
      <Field label="İngilizce ad" htmlFor={`nameEn-${id}`} hint="Müşteri görür.">
        <Input id={`nameEn-${id}`} name="nameEn" required maxLength={80} defaultValue={c?.nameEn} placeholder="Bookmark" />
      </Field>
      <Field label="Seçenekler (EN)" htmlFor={`opt-${id}`} hint="En fazla 3, virgülle. Tek seçenekli üründe boş bırakın.">
        <Input id={`opt-${id}`} name="optionNames" maxLength={200} defaultValue={c?.optionNames.join(", ")} placeholder="Color, Size" />
      </Field>
    </>
  );
}

export default async function ProductCategoriesPage() {
  const repo = await getRepository();
  const [rows, specs, shop] = await Promise.all([repo.list("productCategories"), repo.list("generalSpecs"), getActiveShop()]);
  const categories = [...rows].sort((a, b) => a.name.localeCompare(b.name, "tr"));
  const names = new Set(categories.map((c) => c.name));
  const templates = CATEGORY_TEMPLATES.filter((t) => !names.has(t.name));
  const groups = [...new Set(templates.map((t) => t.group))];
  return (
    <div className="max-w-6xl">
      <PageHeader title="Ürün çeşitleri" description="Mağazanızda sattığınız her ürün türü. Bir çeşit, müşterinin seçeceği seçenekleri belirler; maliyet ve fiyatı ürünün içinde girersiniz." />
      <Card>
        <CardHeader title="Bu mağazanın çeşitleri" description={`Hazır akışlar: ${productTypesFor(shop.businessType).map((t) => PRODUCT_TYPE_LABELS[t]).join(", ")}.`} />
        {categories.length === 0 ? (
          <EmptyState title="Henüz ek çeşit yok">Aşağıdaki hazır çeşitlerden birini ekleyin ya da kendi çeşidinizi yazın.</EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {categories.map((c) => (
              <li key={c.id} className="px-5 py-4" data-category={c.name}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="font-medium">{c.name}</span> <span className="text-sm text-muted">{c.nameEn}</span> {!c.active && <Badge>Kapalı</Badge>}
                    <p className="text-sm text-muted">
                      {c.optionNames.join(" × ") || "Tek seçenek"} · {specs.filter((s) => s.categoryId === c.id).length} ürün
                    </p>
                  </div>
                  {c.active && (
                    <LinkButton href={`/products/new?category=${c.id}`} variant="secondary">
                      Ürün ekle
                    </LinkButton>
                  )}
                </div>
                <details className="mt-2">
                  <summary className="cursor-pointer text-sm text-teal">Düzenle</summary>
                  <ActionForm action={updateCategoryAction.bind(null, c.id)} resetOnSuccess={false} variant="secondary" className="mt-3 grid gap-4 md:grid-cols-3">
                    <Fields c={c} id={c.id} />
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" name="active" defaultChecked={c.active} /> Yeni ürünlerde göster
                    </label>
                  </ActionForm>
                </details>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {groups.length > 0 && (
        <Card className="mt-6">
          <CardHeader title="Hazır çeşitler" />
          <div className="space-y-6 p-5">
            {groups.map((g) => (
              <section key={g}>
                <h3 className="mb-2 text-sm font-medium">{g}</h3>
                <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {templates
                    .filter((t) => t.group === g)
                    .map((t) => (
                      <li key={t.key} className="flex items-center justify-between gap-3 rounded-md border border-line px-4 py-3" data-template={t.key}>
                        <span className="text-sm">
                          {t.name}
                          <span className="block text-xs text-muted">{t.optionNames.join(" × ")}</span>
                        </span>
                        <ActionForm action={addTemplateCategoryAction.bind(null, t.key)} submitLabel="Ekle" variant="secondary" className="flex">
                          {null}
                        </ActionForm>
                      </li>
                    ))}
                </ul>
              </section>
            ))}
          </div>
        </Card>
      )}
      <Card className="mt-6">
        <CardHeader title="Kendi çeşidinizi ekleyin" />
        <div className="p-5">
          <ActionForm action={createCategoryAction} submitLabel="Çeşidi ekle" className="grid gap-4 md:grid-cols-3">
            <Fields id="new" />
          </ActionForm>
        </div>
      </Card>
    </div>
  );
}
