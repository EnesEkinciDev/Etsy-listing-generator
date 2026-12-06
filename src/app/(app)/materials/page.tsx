import Link from "next/link";
import { connection } from "next/server";
import { deleteFigureMaterialAction, saveFigureMaterialAction } from "@/app/actions/materials";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Card, CardHeader, EmptyState, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { requireAnyModule } from "@/lib/auth/access";
import { getRepository } from "@/lib/data";
import { getActiveShop } from "@/lib/data/shops";
import { formatMoney } from "@/lib/domain/client-orders";
import {
  formatUnitCost,
  MATERIAL_CATEGORIES,
  MATERIAL_CATEGORY_LABELS,
  MATERIAL_UNIT_LABELS,
  MATERIAL_UNITS,
  materialUnitCost,
  type FigureMaterial,
} from "@/lib/domain/figure-materials";

export const metadata = { title: "Malzemeler" };

const num = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));

function MaterialFields({ m, k }: { m?: FigureMaterial; k: string }) {
  return (
    <>
      <Field label="Malzeme adı" htmlFor={`name-${k}`} hint="ör. Elegoo ABS-like Grey, eSun PLA+ Beyaz">
        <Input id={`name-${k}`} name="name" required maxLength={120} defaultValue={m?.name ?? ""} />
      </Field>
      <Field label="Tür" htmlFor={`cat-${k}`}>
        <Select id={`cat-${k}`} name="category" defaultValue={m?.category ?? "RESIN"}>
          {MATERIAL_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {MATERIAL_CATEGORY_LABELS[c]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Birim" htmlFor={`unit-${k}`} hint="Reçine/boya ml, filament gram, parça adet">
        <Select id={`unit-${k}`} name="unit" defaultValue={m?.unit ?? "ml"}>
          {MATERIAL_UNITS.map((u) => (
            <option key={u} value={u}>
              {MATERIAL_UNIT_LABELS[u]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Paket içeriği" htmlFor={`size-${k}`} hint="ör. 1000 (1 L şişe / 1 kg makara)">
        <Input id={`size-${k}`} name="packSize" type="number" step="0.001" min="0.001" defaultValue={num(m?.packSize)} />
      </Field>
      <Field label="Paket fiyatı ($)" htmlFor={`price-${k}`} hint="Kargo/vergi dahil ödediğiniz tutar">
        <Input id={`price-${k}`} name="packPrice" type="number" step="0.01" min="0" defaultValue={num(m?.packPrice)} />
      </Field>
      <Field label="Tedarikçi" htmlFor={`sup-${k}`}>
        <Input id={`sup-${k}`} name="supplier" maxLength={120} defaultValue={m?.supplier ?? ""} />
      </Field>
      <Field label="Not" htmlFor={`note-${k}`}>
        <Input id={`note-${k}`} name="note" maxLength={500} defaultValue={m?.note ?? ""} />
      </Field>
    </>
  );
}

export default async function MaterialsPage() {
  await connection();
  await requireAnyModule("clients", "products");
  const shop = await getActiveShop();
  if (shop.businessType !== "FIGURE_3D")
    return (
      <div className="max-w-5xl">
        <PageHeader title="Malzemeler" />
        <Card>
          <EmptyState title="Bu sayfa 3D figür mağazaları içindir">
            Etkin mağaza ({shop.name}) bir duvar kâğıdı mağazası. <Link href="/settings/shops" className="underline">Mağazalar</Link> sekmesinden figür mağazasına geçin.
          </EmptyState>
        </Card>
      </div>
    );
  const repo = await getRepository();
  const [materials, usages] = await Promise.all([repo.list("figureMaterials", { limit: 10_000 }), repo.list("figureMaterialUsage", { limit: 100_000 })]);
  materials.sort((a, b) => Number(b.active) - Number(a.active) || a.category.localeCompare(b.category) || a.name.localeCompare(b.name, "tr"));
  const usedIn = (id: string) => usages.filter((u) => u.materialId === id).length;

  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader
        title="Malzemeler"
        description="Reçine, filament, boya, astar, sarf ve parçaların paket fiyatlarını girin; birim fiyat otomatik hesaplanır. Boyutlar & maliyet sayfasında her boy için ne kadar kullanıldığını girince malzeme maliyeti kendiliğinden hesaplanır."
      />
      <Notice tone="teal" title="Boş fiyat = bilinmiyor">
        Paket içeriği veya fiyatı boşsa birim fiyat “—” görünür ve bu malzemeyi kullanan boyların maliyeti eksik sayılır; sistem 0 varsaymaz. Fiyat değişince yeni paket fiyatını
        girmeniz yeterli, boy maliyetleri hemen güncellenir. Müşteriler bu sayfayı görmez.
      </Notice>

      <Card>
        <CardHeader title="Malzeme listesi" description={`${materials.filter((m) => m.active).length} etkin malzeme · tutarlar USD`} />
        {materials.length === 0 ? (
          <EmptyState title="Henüz malzeme yok">Aşağıdan ilk malzemeyi ekleyin (ör. kullandığınız reçine şişesi ve PLA makarası).</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="figure-materials">
              <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
                <tr>
                  <th className="px-4 py-2">Malzeme</th>
                  <th className="px-4 py-2">Tür</th>
                  <th className="px-4 py-2 text-right">Paket</th>
                  <th className="px-4 py-2 text-right">Paket fiyatı</th>
                  <th className="px-4 py-2 text-right">Birim fiyat</th>
                  <th className="px-4 py-2 text-right">Kullanıldığı boy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {materials.map((m) => (
                  <tr key={m.id} className="align-top" data-material={m.name}>
                    <td className="px-4 py-2">
                      <p className="font-medium">
                        {m.name} {!m.active && <Badge>Pasif</Badge>}
                      </p>
                      {m.supplier && <p className="text-xs text-muted">{m.supplier}</p>}
                      <details className="mt-1">
                        <summary className="cursor-pointer text-xs text-teal">Düzenle</summary>
                        <div className="mt-3 w-[min(100vw-4rem,52rem)] space-y-3">
                          <ActionForm action={saveFigureMaterialAction.bind(null, m.id)} resetOnSuccess={false} className="grid gap-3 sm:grid-cols-3">
                            <MaterialFields m={m} k={m.id} />
                            <label className="flex items-center gap-2 self-end pb-2 text-sm">
                              <input type="checkbox" name="active" defaultChecked={m.active} /> Etkin
                            </label>
                          </ActionForm>
                          <ActionForm action={deleteFigureMaterialAction.bind(null, m.id)} submitLabel="Malzemeyi sil" variant="secondary" className="flex">
                            <span className="sr-only">Sil</span>
                          </ActionForm>
                        </div>
                      </details>
                    </td>
                    <td className="px-4 py-2 text-xs">{MATERIAL_CATEGORY_LABELS[m.category]}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{m.packSize === null ? "—" : `${m.packSize} ${MATERIAL_UNIT_LABELS[m.unit]}`}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{formatMoney(m.packPrice, m.currency)}</td>
                    <td className="px-4 py-2 text-right tabular-nums" data-unit-cost>
                      {materialUnitCost(m) === null ? <Badge tone="amber">Fiyat eksik</Badge> : formatUnitCost(materialUnitCost(m), m.unit)}
                    </td>
                    <td className="px-4 py-2 text-right">{usedIn(m.id) || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader title="Malzeme ekle" />
        <div className="p-5">
          <ActionForm action={saveFigureMaterialAction.bind(null, null)} submitLabel="Malzemeyi ekle" className="grid gap-3 sm:grid-cols-3">
            <MaterialFields k="new" />
          </ActionForm>
        </div>
      </Card>
    </div>
  );
}
