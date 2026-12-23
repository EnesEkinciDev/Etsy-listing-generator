import { addGeneralVariantsAction, deleteGeneralVariantAction, saveGeneralSpecAction, updateGeneralVariantAction } from "@/app/actions/product-categories";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, Notice, Textarea } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { generalTextProblems, variantLabel, variantOptions, type GeneralVariant } from "@/lib/domain/product-categories";

const usd = (n: number | null) => (n === null ? "—" : n.toLocaleString("en-US", { style: "currency", currency: "USD" }));

async function load(productId: string) {
  const repo = await getRepository();
  const [[spec], variants] = await Promise.all([repo.list("generalSpecs", { where: { productId }, limit: 1 }), repo.list("generalVariants", { where: { productId } })]);
  const category = spec ? await repo.get("productCategories", spec.categoryId) : null;
  return { spec, category, variants: variants.reverse() };
}

/** Müşteri metni (İngilizce): bütün kanallar bu metni kullanır. */
export async function GeneralDetailsTab({ productId }: { productId: string }) {
  const { spec, category } = await load(productId);
  if (!spec || !category) return <Notice title="Ürünün çeşidi bulunamadı">Ürünü Ürün çeşitleri sayfasından yeniden oluşturun.</Notice>;
  const problems = generalTextProblems(spec);
  return (
    <div className="space-y-4">
      {problems.length > 0 && (
        <Notice title="Kontrol edilecekler">
          <ul className="list-disc pl-5">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </Notice>
      )}
      <Card>
        <CardHeader title="Ürün bilgisi" description={`${category.name} · Etsy, Shopify ve diğer kanallar bu İngilizce metni kullanır.`} />
        <div className="p-5">
          <ActionForm action={saveGeneralSpecAction.bind(null, productId)} resetOnSuccess={false}>
            <div className="md:col-span-2">
              <Field label="Başlık (EN)" htmlFor="title" hint="En fazla 140 karakter. Shopify'da ilk virgüle kadar olan bölüm ürün adı olur.">
                <Input id="title" name="title" maxLength={200} defaultValue={spec.title ?? ""} placeholder="Moon Phase Lamp, 3D Printed Night Light" />
              </Field>
            </div>
            <div className="md:col-span-2">
              <Field label="Açıklama (EN)" htmlFor="description" hint="Madde için satırı • ile başlatın.">
                <Textarea id="description" name="description" rows={10} maxLength={10000} defaultValue={spec.description ?? ""} />
              </Field>
            </div>
            <Field label="Etiketler (EN)" htmlFor="tags" hint="En fazla 13, virgülle; her biri en fazla 20 karakter.">
              <Textarea id="tags" name="tags" rows={3} defaultValue={spec.tags.join(", ")} />
            </Field>
            <Field label="Malzemeler (EN)" htmlFor="materials">
              <Input id="materials" name="materials" maxLength={300} defaultValue={spec.materials ?? ""} placeholder="PLA, LED light" />
            </Field>
          </ActionForm>
        </div>
      </Card>
    </div>
  );
}

function MoneyFields({ v, id }: { v?: GeneralVariant; id: string }) {
  const rows = [
    ["price", "Satış fiyatı $", v?.price],
    ["unitCost", "Birim maliyet $", v?.unitCost],
    ["shippingCost", "Kargo maliyeti $", v?.shippingCost],
    ["shippingCharged", "Alıcıdan kargo $", v?.shippingCharged],
  ] as const;
  return (
    <>
      {rows.map(([name, label, value]) => (
        <Field key={name} label={label} htmlFor={`${name}-${id}`}>
          <Input id={`${name}-${id}`} name={name} type="number" step="0.01" min="0" defaultValue={value ?? ""} placeholder={name === "price" ? "" : "bilinmiyor"} />
        </Field>
      ))}
      <Field label="Maliyet kaynağı" htmlFor={`costSource-${id}`}>
        <Input id={`costSource-${id}`} name="costSource" maxLength={200} defaultValue={v?.costSource ?? ""} placeholder="Tedarikçi teklifi…" />
      </Field>
    </>
  );
}

export async function GeneralVariantsTab({ productId }: { productId: string }) {
  const { category, variants } = await load(productId);
  if (!category) return <Notice title="Ürünün çeşidi bulunamadı" />;
  const names = category.optionNames;
  return (
    <Card>
      <CardHeader
        title={names.length ? `Varyasyonlar (${names.join(" × ")})` : "Fiyat ve maliyet"}
        description="Değerleri virgülle yazın; bütün birleşimler eklenir. Kârlılık Kanallar sekmesindedir."
      />
      <div className="border-b border-line p-5">
        <ActionForm action={addGeneralVariantsAction.bind(null, productId)} submitLabel="Varyasyonları ekle" className="grid gap-3 md:grid-cols-4">
          {names.map((n, i) => (
            <Field key={n} label={n} htmlFor={`option${i + 1}-new`}>
              <Input id={`option${i + 1}-new`} name={`option${i + 1}`} required placeholder="Virgülle ayırın" />
            </Field>
          ))}
          <MoneyFields id="new" />
        </ActionForm>
      </div>
      {variants.length === 0 ? (
        <EmptyState title="Henüz varyasyon yok" />
      ) : (
        <ul className="divide-y divide-line text-sm">
          {variants.map((v) => (
            <li key={v.id} className="px-5 py-3" data-general-variant={variantLabel(v)}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="font-medium">
                  {variantLabel(v)} {!v.active && <Badge>Kapalı</Badge>}
                </span>
                <span className="flex items-center gap-4">
                  <span>Maliyet: {usd(v.unitCost)}</span>
                  <span>Fiyat: {usd(v.price)}</span>
                  <form action={deleteGeneralVariantAction.bind(null, productId, v.id)}>
                    <Button variant="ghost" className="text-xs text-burgundy">
                      Sil
                    </Button>
                  </form>
                </span>
              </div>
              <details className="mt-1">
                <summary className="cursor-pointer text-xs text-teal">Düzenle</summary>
                <ActionForm action={updateGeneralVariantAction.bind(null, productId, v.id)} submitLabel="Güncelle" resetOnSuccess={false} variant="secondary" className="mt-3 grid gap-3 md:grid-cols-4">
                  {names.map((n, i) => (
                    <Field key={n} label={n} htmlFor={`option${i + 1}-${v.id}`}>
                      <Input id={`option${i + 1}-${v.id}`} name={`option${i + 1}`} required maxLength={100} defaultValue={variantOptions(v)[i]} />
                    </Field>
                  ))}
                  <MoneyFields v={v} id={v.id} />
                  <label className="flex items-center gap-2">
                    <input type="checkbox" name="active" defaultChecked={v.active} /> Satışta
                  </label>
                </ActionForm>
              </details>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
