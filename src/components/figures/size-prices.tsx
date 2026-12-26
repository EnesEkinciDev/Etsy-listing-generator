import Link from "next/link";
import { saveFigureSizeAction } from "@/app/actions/sizes";
import { SizePriceGrid, type GridRow } from "@/components/figures/size-price-grid";
import { ActionForm } from "@/components/settings-forms";
import { Card, CardHeader, EmptyState, Field, Input, Notice } from "@/components/ui";
import type { Repository } from "@/lib/data/repository";
import { hasPermission, type MemberAccess } from "@/lib/domain/access";
import { pickSizeRule } from "@/lib/domain/client-pricing";
import { usageCost } from "@/lib/domain/figure-materials";
import { FIGURE_FINISHES, figureSettingsOf } from "@/lib/domain/figures";

/** Bir figür mağazasının fiyat tablosu ve boy ekleme formu. Mağaza paneli ve ana panel aynı bileşeni kullanır. */
export async function SizePrices({ shopId, repo, access }: { shopId: string; repo: Repository; access: MemberAccess }) {
  const [allSizes, costs, rules, materials, usages, fees, brand] = await Promise.all([
    repo.listSizes(),
    repo.list("figureSizeCosts", { limit: 10_000 }),
    repo.list("clientPriceRules", { where: { clientId: null }, limit: 10_000 }),
    repo.list("figureMaterials", { limit: 10_000 }),
    repo.list("figureMaterialUsage", { limit: 100_000 }),
    repo.getActiveFeeSchedule(),
    repo.getBrandSettings(),
  ]);
  const sizes = allSizes.filter((s) => s.kind === "FIGURE_HEIGHT").sort((a, b) => Number(b.active) - Number(a.active) || a.widthIn - b.widthIn);
  const rows: GridRow[] = sizes.flatMap((s) =>
    FIGURE_FINISHES.map((finish) => {
      const c = costs.find((x) => x.sizeId === s.id && x.finish === finish);
      const rule = pickSizeRule(rules, s.id, finish);
      const u = usageCost(
        usages.filter((x) => x.sizeId === s.id && x.finish === finish),
        materials,
      );
      return {
        sizeId: s.id,
        sizeLabel: s.label,
        active: s.active,
        finish,
        values: {
          materialCost: c?.materialCost ?? null,
          printCost: c?.printCost ?? null,
          prepCost: c?.prepCost ?? null,
          paintCost: c?.paintCost ?? null,
          packagingCost: c?.packagingCost ?? null,
          otherCost: c?.otherCost ?? null,
          shippingCost: c?.shippingCost ?? null,
          shippingCharged: c?.shippingCharged ?? null,
          salePrice: c?.salePrice ?? null,
          clientPrice: rule?.active ? rule.unitPrice : null,
        },
        usage: { hasUsage: u.hasUsage, total: u.total, missing: u.missing },
      };
    }),
  );
  const sale = figureSettingsOf(brand).activeSalePct;
  const canEdit = access.role !== "VIEWER";
  const canPrice = hasPermission(access, "price-management");
  return (
    <>
      {!canPrice && canEdit && (
        <Notice title="Satış fiyatları salt okunur">Maliyetleri düzenleyebilirsiniz. Satış fiyatı, müşteri fiyatı ve kâr marjı için mağaza sahibinden “Fiyat yönetimi” yetkisi isteyin.</Notice>
      )}
      <Card>
        <CardHeader
          title="Boy ve bitişe göre fiyatlar"
          description={
            <>
              Tutarlar USD. Etsy kârı, Etsy ücretleri{sale ? ` ve mağazadaki %${sale} indirim` : ""} düşüldükten sonra kalandır. Boş hücre bilinmiyor demektir, 0 sayılmaz.
              Etsy fiyatı ve maliyetler, kendi değeri girilmemiş figür ürünlerine otomatik yansır.
            </>
          }
        />
        {rows.length === 0 ? (
          <EmptyState title="Henüz boy yok">Aşağıdan ilk boyu ekleyin.</EmptyState>
        ) : (
          <SizePriceGrid
            key={shopId}
            shopId={shopId}
            rows={rows}
            fees={fees}
            opts={{ minMarginPct: brand.minMarginPct, targetMarginPct: brand.targetMarginPct }}
            activeSalePct={sale}
            canEdit={canEdit}
            canPrice={canPrice}
          />
        )}
      </Card>
      {canEdit && (
        <Card>
          <CardHeader title="Yeni boy ekle" description="Boyasız ve boyalı satırları tabloya birlikte eklenir." />
          <div className="p-5">
            <ActionForm action={saveFigureSizeAction.bind(null, shopId, null)} submitLabel="Boyu ekle" className="grid gap-3 sm:grid-cols-3">
              <Field label="Boy (inç)" htmlFor="new-height">
                <Input id="new-height" name="heightIn" type="number" step="0.01" min="0.5" required />
              </Field>
              <Field label="Etiket (isteğe bağlı)" htmlFor="new-label" hint="Boş = otomatik (ör. 9 inch / 22.9 cm)">
                <Input id="new-label" name="label" maxLength={80} />
              </Field>
            </ActionForm>
          </div>
        </Card>
      )}
    </>
  );
}

/** Ana panelde figür mağazası seçimi. */
export function ShopPicker({ shops, activeId }: { shops: { id: string; name: string }[]; activeId: string }) {
  if (shops.length < 2) return null;
  return (
    <nav className="flex flex-wrap gap-1 border-b border-line" aria-label="Figür mağazaları">
      {shops.map((s) => (
        <Link
          key={s.id}
          href={`/ana-panel/fiyatlar?magaza=${s.id}`}
          aria-current={s.id === activeId ? "page" : undefined}
          className={`-mb-px border-b-2 px-3 py-2 text-sm ${s.id === activeId ? "border-charcoal font-medium" : "border-transparent text-muted hover:text-charcoal"}`}
        >
          {s.name}
        </Link>
      ))}
    </nav>
  );
}
