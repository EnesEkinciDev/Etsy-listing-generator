import Link from "next/link";
import { connection } from "next/server";
import { removeMaterialUsageAction, saveMaterialUsageAction } from "@/app/actions/materials";
import { saveFigureSizeAction, saveSizeCostAction } from "@/app/actions/sizes";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { getMemberAccess, requireAnyModule } from "@/lib/auth/access";
import { getRepository } from "@/lib/data";
import { getActiveShop } from "@/lib/data/shops";
import { hasPermission } from "@/lib/domain/access";
import { formatMoney } from "@/lib/domain/client-orders";
import { isSizeOnlyRule, type ClientPriceRule } from "@/lib/domain/client-pricing";
import { formatUnitCost, MATERIAL_UNIT_LABELS, materialUnitCost, usageCost, type FigureMaterial, type UsageCost } from "@/lib/domain/figure-materials";
import { SIZE_COST_FIELDS, sizeCostBreakdown, sizeMargin, type FigureSizeCost } from "@/lib/domain/figure-sizes";
import { FIGURE_FINISHES, FINISH_LABELS, PRINT_MATERIAL_LABELS, PRINT_MATERIALS, type FigureFinish } from "@/lib/domain/figures";
import type { ProductSize } from "@/lib/domain/types";

export const metadata = { title: "Boyutlar & maliyet" };

const num = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));

function CostCell({ cost, finish, rule, usage }: { cost: FigureSizeCost | null; finish: FigureFinish; rule: ClientPriceRule | null; usage: UsageCost }) {
  const b = sizeCostBreakdown(cost, finish, usage);
  const price = rule?.active ? rule.unitPrice : null;
  const m = sizeMargin(price, b.total);
  return (
    <td className="px-4 py-2 text-right align-top" data-cost={finish}>
      <p className="tabular-nums">
        {b.total === null ? <Badge tone="amber">{b.missing.length} kalem eksik</Badge> : <span title="Toplam maliyet">{formatMoney(b.total)}</span>}
      </p>
      <p className="text-xs text-muted">
        Müşteri: <span className="tabular-nums text-charcoal" data-price>{price === null ? "—" : formatMoney(price)}</span>
      </p>
      {m.profit !== null && (
        <p className={`text-[11px] tabular-nums ${m.profit < 0 ? "text-burgundy" : "text-teal"}`}>
          Kâr {formatMoney(m.profit)}
          {m.marginPct !== null ? ` (%${m.marginPct})` : ""}
        </p>
      )}
    </td>
  );
}

function CostForm({
  size,
  finish,
  cost,
  rule,
  canPrice,
  usage,
  materials,
}: {
  size: ProductSize;
  finish: FigureFinish;
  cost: FigureSizeCost | null;
  rule: ClientPriceRule | null;
  canPrice: boolean;
  usage: UsageCost;
  materials: FigureMaterial[];
}) {
  const k = `${size.id}-${finish}`;
  const b = sizeCostBreakdown(cost, finish, usage);
  return (
    <div className="rounded-md border border-line p-4" data-cost-form={finish}>
      <p className="mb-3 text-sm font-medium">{FINISH_LABELS[finish]}</p>
      <ActionForm action={saveSizeCostAction.bind(null, size.id, finish)} resetOnSuccess={false} className="grid gap-3 sm:grid-cols-2">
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
        {SIZE_COST_FIELDS.filter((f) => !("paintedOnly" in f && f.paintedOnly && finish === "UNPAINTED")).map((f) =>
          f.key === "materialCost" && usage.hasUsage ? (
            <div key={f.key} className="text-xs text-muted">
              <input type="hidden" name="materialCost" value={num(cost?.materialCost)} />
              {f.label}: <b className="text-charcoal">{formatMoney(usage.total)}</b>
              <p>Aşağıdaki malzeme kullanımından hesaplanır.</p>
            </div>
          ) : (
            <Field key={f.key} label={`${f.label} ($)`} htmlFor={`${f.key}-${k}`} hint={f.required ? (f.key === "materialCost" ? "ya da aşağıdan malzeme ekleyin" : undefined) : "Boşsa yok sayılır"}>
              <Input id={`${f.key}-${k}`} name={f.key} type="number" step="0.01" min="0" defaultValue={num(cost?.[f.key])} />
            </Field>
          ),
        )}
        <Field label="Not" htmlFor={`note-${k}`}>
          <Input id={`note-${k}`} name="note" maxLength={500} defaultValue={cost?.note ?? ""} />
        </Field>
        {canPrice ? (
          <Field label="Müşteri fiyatı ($, adet başı)" htmlFor={`cp-${k}`} hint="Tüm müşteriler için varsayılan. Boş = fiyat yok.">
            <Input id={`cp-${k}`} name="clientPrice" type="number" step="0.01" min="0" defaultValue={rule?.active ? String(rule.unitPrice) : ""} />
          </Field>
        ) : (
          <div className="text-xs text-muted">
            Müşteri fiyatı: <b className="text-charcoal">{rule?.active ? formatMoney(rule.unitPrice) : "—"}</b>
            <p>Değiştirmek için “Fiyat yönetimi” yetkisi gerekir.</p>
          </div>
        )}
        <p className="text-xs text-muted sm:col-span-2">
          Toplam maliyet: <b className="text-charcoal">{formatMoney(b.total)}</b>
          {b.missing.length > 0 && <> · Eksik: {b.missing.join(", ")}</>}
        </p>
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
        <PageHeader title="Boyutlar & maliyet" />
        <Card>
          <EmptyState title="Bu sayfa 3D figür mağazaları içindir">
            Etkin mağaza ({shop.name}) bir duvar kâğıdı mağazası. <Link href="/settings/shops" className="underline">Mağazalar</Link> sekmesinden figür mağazasına geçin.
          </EmptyState>
        </Card>
      </div>
    );
  const repo = await getRepository();
  const [allSizes, costs, rules, access, materials, usages] = await Promise.all([
    repo.listSizes(),
    repo.list("figureSizeCosts", { limit: 10_000 }),
    repo.list("clientPriceRules", { where: { clientId: null }, limit: 10_000 }),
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
  const canPrice = hasPermission(access, "price-management");
  const costOf = (sizeId: string, f: FigureFinish) => costs.find((c) => c.sizeId === sizeId && c.finish === f) ?? null;
  const ruleOf = (sizeId: string, f: FigureFinish) =>
    rules.filter((r) => isSizeOnlyRule(r) && r.sizeId === sizeId && r.finish === f).sort((a, b) => Number(b.active) - Number(a.active))[0] ?? null;

  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader
        title="Boyutlar & maliyet"
        description="Figür boylarını buradan ekleyin ve her boy için boyasız/boyalı maliyet kalemlerini girin. Müşteriler portalda bu boylardan seçerek sipariş verir ve “müşteri fiyatı”nı görür; maliyetleri göremez."
      />
      <Notice tone="teal" title="Boş alan = bilinmiyor">
        Bir maliyet kalemi boşsa toplam “eksik” görünür, sistem 0 varsaymaz. Malzeme tutarını elle girebilir ya da{" "}
        <Link className="underline" href="/materials">
          Malzemeler
        </Link>{" "}
        listesinden kullanım ekleyerek otomatik hesaplatabilirsiniz. Müşteri fiyatı, varsayılan fiyat listesine boy kuralı olarak kaydedilir; bir müşteriye farklı fiyat
        vermek için o müşterinin sayfasından boy seçerek özel fiyat ekleyin. Ürün adına özel bir fiyat (ör. “Kratos”) boy fiyatının önüne geçer.
      </Notice>

      <Card>
        <CardHeader title="Boy listesi" description={`${sizes.filter((s) => s.active).length} etkin boy · tutarlar USD`} />
        {sizes.length === 0 ? (
          <EmptyState title="Henüz boy yok">Aşağıdan ilk boyu ekleyin.</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="figure-sizes">
              <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
                <tr>
                  <th className="px-4 py-2">Boy</th>
                  {FIGURE_FINISHES.map((f) => (
                    <th key={f} className="px-4 py-2 text-right">
                      {FINISH_LABELS[f]}: maliyet / müşteri fiyatı
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {sizes.map((s) => (
                  <tr key={s.id} className="align-top" data-size={s.label}>
                    <td className="px-4 py-2">
                      <p className="font-medium">
                        {s.label} {!s.active && <Badge>Pasif</Badge>}
                      </p>
                      <details className="mt-1">
                        <summary className="cursor-pointer text-xs text-teal">Düzenle</summary>
                        <div className="mt-3 w-[min(100vw-4rem,56rem)] space-y-4">
                          <ActionForm action={saveFigureSizeAction.bind(null, s.id)} resetOnSuccess={false} submitLabel="Boyu kaydet" className="grid gap-3 sm:grid-cols-3">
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
                              <CostForm
                                key={f}
                                size={s}
                                finish={f}
                                cost={costOf(s.id, f)}
                                rule={ruleOf(s.id, f)}
                                canPrice={canPrice}
                                usage={usageOf(s.id, f)}
                                materials={activeMaterials}
                              />
                            ))}
                          </div>
                        </div>
                      </details>
                    </td>
                    {FIGURE_FINISHES.map((f) => (
                      <CostCell key={f} cost={costOf(s.id, f)} finish={f} rule={ruleOf(s.id, f)} usage={usageOf(s.id, f)} />
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader title="Yeni boy ekle" description="Boyu inç olarak girin; etiket otomatik oluşur. Eklenen boy ürün varyasyonlarında ve müşteri portalında seçilebilir." />
        <div className="p-5">
          <ActionForm action={saveFigureSizeAction.bind(null, null)} submitLabel="Boyu ekle" className="grid gap-3 sm:grid-cols-3">
            <Field label="Boy (inç)" htmlFor="new-height">
              <Input id="new-height" name="heightIn" type="number" step="0.01" min="0.5" required />
            </Field>
            <Field label="Etiket (isteğe bağlı)" htmlFor="new-label" hint="ör. 9 inch / 22.9 cm">
              <Input id="new-label" name="label" maxLength={80} />
            </Field>
          </ActionForm>
        </div>
      </Card>
    </div>
  );
}
