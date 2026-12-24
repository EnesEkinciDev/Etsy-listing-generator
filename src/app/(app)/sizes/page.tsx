import Link from "next/link";
import { connection } from "next/server";
import { removeMaterialUsageAction, saveMaterialUsageAction } from "@/app/actions/materials";
import { saveFigureSizeAction, saveSizeDetailAction } from "@/app/actions/sizes";
import { SizePrices } from "@/components/figures/size-prices";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";
import { getMemberAccess, requireAnyModule } from "@/lib/auth/access";
import { getRepository } from "@/lib/data";
import { getActiveShop } from "@/lib/data/shops";
import { formatMoney } from "@/lib/domain/client-orders";
import { formatUnitCost, MATERIAL_UNIT_LABELS, materialUnitCost, usageCost, type FigureMaterial, type UsageCost } from "@/lib/domain/figure-materials";
import type { FigureSizeCost } from "@/lib/domain/figure-sizes";
import { FIGURE_FINISHES, FINISH_LABELS, PRINT_MATERIAL_LABELS, PRINT_MATERIALS, type FigureFinish } from "@/lib/domain/figures";
import type { ProductSize } from "@/lib/domain/types";

export const metadata = { title: "Fiyat & maliyet" };

const num = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));

function DetailForm({ shopId, size, finish, cost, usage, materials }: { shopId: string; size: ProductSize; finish: FigureFinish; cost: FigureSizeCost | null; usage: UsageCost; materials: FigureMaterial[] }) {
  const k = `${size.id}-${finish}`;
  return (
    <div className="rounded-md border border-line p-4" data-detail-form={finish}>
      <p className="mb-3 text-sm font-medium">{FINISH_LABELS[finish]}</p>
      <ActionForm action={saveSizeDetailAction.bind(null, shopId, size.id, finish)} resetOnSuccess={false} className="grid gap-3 sm:grid-cols-2">
        <Field label="Malzeme türü" htmlFor={`pm-${k}`}>
          <Select id={`pm-${k}`} name="printMaterial" defaultValue={cost?.printMaterial ?? ""}>
            <option value="">Seçilmedi</option>
            {PRINT_MATERIALS.map((m) => (
              <option key={m} value={m}>
                {PRINT_MATERIAL_LABELS[m].replace(/ \(.*\)$/, "")}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Baskı süresi (saat)" htmlFor={`ph-${k}`} hint="Bilgi amaçlı">
          <Input id={`ph-${k}`} name="printHours" type="number" step="0.1" min="0" defaultValue={num(cost?.printHours)} />
        </Field>
        <Field label="Not" htmlFor={`note-${k}`}>
          <Input id={`note-${k}`} name="note" maxLength={500} defaultValue={cost?.note ?? ""} />
        </Field>
      </ActionForm>
      <div className="mt-4 border-t border-line pt-3" data-usage={finish}>
        <p className="text-xs font-medium uppercase text-muted">Malzeme kullanımı</p>
        {usage.lines.length === 0 ? (
          <p className="mt-1 text-xs text-muted">Henüz yok. Eklerseniz malzeme tutarı miktar × birim fiyattan hesaplanır.</p>
        ) : (
          <ul className="mt-1 divide-y divide-line text-xs">
            {usage.lines.map((l) => (
              <li key={l.usageId} className="flex items-center gap-2 py-1">
                <span className="flex-1">
                  {l.name}: {l.quantity} {l.unit ? MATERIAL_UNIT_LABELS[l.unit] : ""}
                  {l.unitCost !== null && l.unit ? <span className="text-muted"> × {formatUnitCost(l.unitCost, l.unit)}</span> : null}
                </span>
                <b className="tabular-nums">{l.amount === null ? <Badge tone="amber">fiyat eksik</Badge> : formatMoney(l.amount)}</b>
                <form action={removeMaterialUsageAction.bind(null, l.usageId)}>
                  <Button variant="ghost" className="px-1 text-xs text-burgundy" aria-label={`${l.name} kaldır`}>
                    ✕
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        )}
        {materials.length === 0 ? (
          <p className="mt-2 text-xs text-muted">
            Önce <Link className="text-teal underline" href="/materials">Malzemeler</Link> sayfasından malzeme ekleyin.
          </p>
        ) : (
          <ActionForm action={saveMaterialUsageAction.bind(null, size.id, finish)} submitLabel="Ekle" variant="secondary" className="mt-2 grid grid-cols-[1fr_6rem] gap-2">
            <Select name="materialId" aria-label="Malzeme" defaultValue="">
              <option value="" disabled>
                Malzeme seçin
              </option>
              {materials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({MATERIAL_UNIT_LABELS[m.unit]}
                  {materialUnitCost(m) === null ? ", fiyat yok" : `, ${formatUnitCost(materialUnitCost(m), m.unit)}`})
                </option>
              ))}
            </Select>
            <Input name="quantity" type="number" step="0.001" min="0.001" placeholder="Miktar" aria-label="Miktar" required />
          </ActionForm>
        )}
      </div>
    </div>
  );
}

export default async function SizesPage() {
  await connection();
  await requireAnyModule("clients", "products");
  const shop = await getActiveShop();
  if (shop.businessType !== "FIGURE_3D")
    return (
      <div className="max-w-5xl">
        <PageHeader title="Fiyat & maliyet" />
        <Card>
          <EmptyState title="Bu sayfa 3D figür mağazaları içindir">
            Etkin mağaza ({shop.name}) bir duvar kâğıdı mağazası. <Link href="/settings/shops" className="underline">Mağazalar</Link> sekmesinden figür mağazasına geçin.
          </EmptyState>
        </Card>
      </div>
    );
  const repo = await getRepository();
  const [allSizes, costs, access, materials, usages] = await Promise.all([
    repo.listSizes(),
    repo.list("figureSizeCosts", { limit: 10_000 }),
    getMemberAccess(),
    repo.list("figureMaterials", { limit: 10_000 }),
    repo.list("figureMaterialUsage", { limit: 100_000 }),
  ]);
  const activeMaterials = materials.filter((m) => m.active).sort((a, b) => a.name.localeCompare(b.name, "tr"));
  const usageOf = (sizeId: string, f: FigureFinish) =>
    usageCost(
      usages.filter((u) => u.sizeId === sizeId && u.finish === f),
      materials,
    );
  const sizes = allSizes.filter((s) => s.kind === "FIGURE_HEIGHT").sort((a, b) => Number(b.active) - Number(a.active) || a.widthIn - b.widthIn);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fiyat & maliyet"
        description="Her boy için boyasız ve boyalı figürün üretim, işçilik, ambalaj, kargo ve satış fiyatını tek tabloda düzenleyin."
      />
      <SizePrices shopId={shop.id} repo={repo} access={access} />
      {sizes.length > 0 && access.role !== "VIEWER" && (
        <Card>
          <CardHeader title="Boy ayrıntıları" description="Etiket ve etkinlik, malzeme türü ve malzeme kullanımı. Kullanım eklerseniz tablodaki malzeme tutarı kendiliğinden hesaplanır." />
          <ul className="divide-y divide-line text-sm" data-testid="figure-sizes">
            {sizes.map((s) => (
              <li key={s.id} className="px-5 py-2.5" data-size={s.label}>
                <details>
                  <summary className="cursor-pointer font-medium">
                    {s.label} {!s.active && <Badge>Pasif</Badge>}
                  </summary>
                  <div className="mt-3 space-y-4 pb-3">
                    <ActionForm action={saveFigureSizeAction.bind(null, shop.id, s.id)} resetOnSuccess={false} submitLabel="Boyu kaydet" className="grid gap-3 sm:grid-cols-3">
                      <Field label="Boy (inç)" htmlFor={`h-${s.id}`}>
                        <Input id={`h-${s.id}`} name="heightIn" type="number" step="0.01" min="0.5" required defaultValue={num(s.heightIn ?? s.widthIn)} />
                      </Field>
                      <Field label="Etiket" htmlFor={`l-${s.id}`} hint="Boş = otomatik (ör. 12 inch / 30.5 cm)">
                        <Input id={`l-${s.id}`} name="label" maxLength={80} defaultValue={s.label} />
                      </Field>
                      <label className="flex items-center gap-2 self-end pb-2 text-sm">
                        <input type="checkbox" name="active" defaultChecked={s.active} /> Etkin (müşteriler seçebilir)
                      </label>
                    </ActionForm>
                    <div className="grid gap-4 lg:grid-cols-2">
                      {FIGURE_FINISHES.map((f) => (
                        <DetailForm
                          key={f}
                          shopId={shop.id}
                          size={s}
                          finish={f}
                          cost={costs.find((c) => c.sizeId === s.id && c.finish === f) ?? null}
                          usage={usageOf(s.id, f)}
                          materials={activeMaterials}
                        />
                      ))}
                    </div>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
