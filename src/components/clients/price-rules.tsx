import { deletePriceRuleAction, savePriceRuleAction, updatePriceRuleAction } from "@/app/actions/clients";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Button, Card, CardHeader, Field, Input, Select } from "@/components/ui";
import { formatMoney } from "@/lib/domain/client-orders";
import type { ClientPriceRule } from "@/lib/domain/client-pricing";
import { FIGURE_FINISHES, FINISH_LABELS } from "@/lib/domain/figures";

export interface SizeOption {
  id: string;
  label: string;
}

function RuleFields({ rule, k, sizes }: { rule?: ClientPriceRule; k: string; sizes: SizeOption[] }) {
  return (
    <>
      {sizes.length > 0 && (
        <>
          <Field label="Boy (3D, isteğe bağlı)" htmlFor={`size-${k}`} hint="Boy seçerseniz SKU/kelime gerekmez: bu boydaki tüm siparişlere uygulanır.">
            <Select id={`size-${k}`} name="sizeId" defaultValue={rule?.sizeId ?? ""}>
              <option value="">Boydan bağımsız</option>
              {sizes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Bitiş" htmlFor={`finish-${k}`}>
            <Select id={`finish-${k}`} name="finish" defaultValue={rule?.finish ?? ""}>
              <option value="">Her ikisi</option>
              {FIGURE_FINISHES.map((f) => (
                <option key={f} value={f}>
                  {FINISH_LABELS[f]}
                </option>
              ))}
            </Select>
          </Field>
        </>
      )}
      <Field label="Ürün adı (müşteri görür)" htmlFor={`label-${k}`} hint="ör. Kratos figür, 12 inch, boyalı">
        <Input id={`label-${k}`} name="label" required maxLength={160} defaultValue={rule?.label ?? ""} />
      </Field>
      <Field label="Birim fiyat (USD)" htmlFor={`price-${k}`}>
        <Input id={`price-${k}`} name="unitPrice" required inputMode="decimal" defaultValue={rule ? String(rule.unitPrice) : ""} />
      </Field>
      <Field label="SKU (varsa)" htmlFor={`sku-${k}`} hint="Etsy dosyasındaki SKU birebir eşleşir; en güvenilir yol.">
        <Input id={`sku-${k}`} name="sku" maxLength={80} defaultValue={rule?.sku ?? ""} />
      </Field>
      <Field label="Ürün adında geçen kelime" htmlFor={`kw-${k}`} hint="SKU yoksa: Etsy ürün adında bu kelime geçerse eşleşir (büyük/küçük harf fark etmez).">
        <Input id={`kw-${k}`} name="keyword" maxLength={120} defaultValue={rule?.keyword ?? ""} />
      </Field>
      <Field label="Varyasyonda geçen kelime (isteğe bağlı)" htmlFor={`vkw-${k}`} hint="ör. 12 inch, Painted. Boy/boya farkı için.">
        <Input id={`vkw-${k}`} name="variationKeyword" maxLength={120} defaultValue={rule?.variationKeyword ?? ""} />
      </Field>
      <Field label="Not" htmlFor={`note-${k}`}>
        <Input id={`note-${k}`} name="note" maxLength={500} defaultValue={rule?.note ?? ""} />
      </Field>
    </>
  );
}

function ruleTarget(r: ClientPriceRule, sizes: SizeOption[]) {
  const parts = [
    r.sku ? `SKU = ${r.sku}` : r.keyword ? `ad içinde “${r.keyword}”` : null,
    r.sizeId ? `boy ${sizes.find((s) => s.id === r.sizeId)?.label ?? "(pasif boy)"}` : null,
    r.finish ? FINISH_LABELS[r.finish].toLocaleLowerCase("tr") : null,
    r.variationKeyword ? `varyasyon “${r.variationKeyword}”` : null,
  ];
  return parts.filter(Boolean).join(" · ");
}

/**
 * Fiyat listesi kartı. clientId null → tüm müşteriler için varsayılan fiyatlar;
 * dolu → yalnızca o müşteriye özel fiyatlar (varsayılanın önüne geçer).
 */
export function PriceRulesCard({
  clientId,
  rules,
  title,
  description,
  canEdit,
  sizes = [],
}: {
  /** 3D boy listesi (figür mağazası); boşsa boy alanları gösterilmez. */
  sizes?: SizeOption[];
  clientId: string | null;
  rules: ClientPriceRule[];
  title: string;
  description: string;
  /** “Fiyat yönetimi” yetkisi: yoksa liste salt okunur gösterilir. */
  canEdit: boolean;
}) {
  const k = clientId ?? "default";
  return (
    <Card data-testid={`price-rules-${k}`}>
      <CardHeader title={title} description={description} action={canEdit ? undefined : <Badge>Salt okunur</Badge>} />
      {rules.length === 0 ? (
        <p className="px-5 py-4 text-sm text-muted">Henüz fiyat yok. Fiyatı olmayan siparişler “fiyat bekleniyor” olarak görünür.</p>
      ) : (
        <div className="divide-y divide-line">
          {rules.map((r) =>
            !canEdit ? (
              <div key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm" data-rule={r.label}>
                <span className="font-medium">{r.label}</span>
                <span className="tabular-nums">{formatMoney(r.unitPrice, r.currency)}</span>
                <span className="text-xs text-muted">
                  {ruleTarget(r, sizes)}
                </span>
                {!r.active && <Badge>Pasif</Badge>}
              </div>
            ) : (
            <details key={r.id} className="px-5 py-3" data-rule={r.label}>
              <summary className="flex cursor-pointer flex-wrap items-center gap-3 text-sm">
                <span className="font-medium">{r.label}</span>
                <span className="tabular-nums">{formatMoney(r.unitPrice, r.currency)}</span>
                <span className="text-xs text-muted">
                  {ruleTarget(r, sizes)}
                </span>
                {!r.active && <Badge>Pasif</Badge>}
              </summary>
              <div className="mt-3">
                <ActionForm action={updatePriceRuleAction.bind(null, r.id)} resetOnSuccess={false} className="grid gap-3 md:grid-cols-3">
                  <RuleFields rule={r} k={r.id} sizes={sizes} />
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="active" defaultChecked={r.active} /> Aktif
                  </label>
                </ActionForm>
                <form action={deletePriceRuleAction.bind(null, r.id)} className="mt-2">
                  <Button variant="ghost" className="px-0 text-xs text-burgundy">
                    Fiyatı sil
                  </Button>
                </form>
              </div>
            </details>
            ),
          )}
        </div>
      )}
      {canEdit ? (
        <div className="border-t border-line p-5">
          <p className="mb-3 text-sm font-medium">Fiyat ekle</p>
          <ActionForm action={savePriceRuleAction.bind(null, clientId)} submitLabel="Fiyatı ekle" className="grid gap-3 md:grid-cols-3">
            <RuleFields k={`new-${k}`} sizes={sizes} />
          </ActionForm>
        </div>
      ) : (
        <p className="border-t border-line px-5 py-3 text-xs text-muted">
          Fiyatları yalnızca “Fiyat yönetimi” yetkisi olan kişiler değiştirebilir. Siz listeyi görüp siparişlere uygulayabilirsiniz.
        </p>
      )}
    </Card>
  );
}
