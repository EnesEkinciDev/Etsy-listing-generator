"use client";
import { useMemo, useState, useTransition } from "react";
import type { ActionState } from "@/app/actions/products";
import { saveSizePricesAction, type SizePriceChange } from "@/app/actions/sizes";
import { FormStatus } from "@/components/form-status";
import { Badge, Button, Input } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { UsageCost } from "@/lib/domain/figure-materials";
import { isPriceKey, marginProblem, parseAmount, parseMargin, priceSizeRow, type SizePriceKey, type SizePriceValues } from "@/lib/domain/figure-pricing";
import type { FigureFinish } from "@/lib/domain/figures";
import type { RecommendationOptions } from "@/lib/domain/pricing";
import type { FeeSchedule } from "@/lib/domain/types";

export interface GridRow {
  sizeId: string;
  sizeLabel: string;
  active: boolean;
  finish: FigureFinish;
  values: SizePriceValues;
  usage: Pick<UsageCost, "hasUsage" | "total" | "missing">;
}

const COLUMNS: { key: SizePriceKey; label: string; full: string }[] = [
  { key: "materialCost", label: "Malzeme", full: "Malzeme (reçine / PLA)" },
  { key: "printCost", label: "Baskı", full: "Baskı (makine, elektrik)" },
  { key: "prepCost", label: "Hazırlık işçiliği", full: "Hazırlık işçiliği (destek, kürleme, zımpara)" },
  { key: "paintCost", label: "Boyama işçiliği", full: "Boyama işçiliği" },
  { key: "packagingCost", label: "Ambalaj", full: "Ambalaj" },
  { key: "otherCost", label: "Diğer", full: "Diğer (mıknatıs, taban, sarf); boşsa yok sayılır" },
  { key: "shippingCost", label: "Sizin ödediğiniz", full: "Sizin ödediğiniz kargo" },
  { key: "shippingCharged", label: "Alıcıdan alınan", full: "Alıcıdan alınan kargo; ücretsizse 0" },
  { key: "salePrice", label: "Etsy", full: "Etsy normal satış fiyatı (indirim öncesi)" },
  { key: "clientPrice", label: "Müşteri", full: "Üretim müşterisinin portalda gördüğü fiyat" },
];
const FINISH_SHORT: Record<FigureFinish, string> = { UNPAINTED: "Boyasız", PAINTED: "Boyalı" };

const usd = (n: number | null) => (n === null ? "—" : n.toLocaleString("en-US", { style: "currency", currency: "USD" }));
const show = (n: number | null) => (n === null ? "" : String(n));
const cellId = (r: GridRow, k: SizePriceKey) => `${r.sizeId}|${r.finish}|${k}`;

/**
 * Boy × boyasız/boyalı tablosu: hücreler yerinde düzenlenir, kâr yazarken hesaplanır, tek düğmeyle kaydedilir.
 * Kâr marjı değişince önerilen fiyatlar yeniden hesaplanır; öneri tek tek ya da topluca Etsy fiyatına alınır.
 */
export function SizePriceGrid({
  shopId,
  rows,
  fees,
  opts,
  activeSalePct,
  canEdit,
  canPrice,
}: {
  shopId: string;
  rows: GridRow[];
  fees: FeeSchedule;
  opts: RecommendationOptions;
  activeSalePct: number | null;
  canEdit: boolean;
  canPrice: boolean;
}) {
  // Yalnızca kullanıcının dokunduğu hücreler; gerisi sunucudan gelen değerdir.
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [marginText, setMarginText] = useState<string | null>(null);
  const [state, setState] = useState<ActionState>({});
  const [pending, startTransition] = useTransition();

  const margin = marginText === null ? opts.targetMarginPct : parseMargin(marginText);
  const marginChanged = margin !== opts.targetMarginPct;
  const marginError = marginChanged ? marginProblem(margin, opts.minMarginPct) : null;

  const computed = useMemo(
    () =>
      rows.map((r) => {
        const values = { ...r.values };
        const changed: SizePriceChange["values"] = {};
        let invalid = false;
        for (const { key } of COLUMNS) {
          const text = edits[cellId(r, key)];
          if (text === undefined) continue;
          const n = parseAmount(text);
          if (Number.isNaN(n)) {
            invalid = true;
            values[key] = null;
          } else {
            values[key] = n;
            if (n !== r.values[key]) changed[key] = n;
          }
        }
        return {
          row: r,
          changed,
          invalid,
          salePrice: values.salePrice,
          pricing: priceSizeRow(values, r.finish, r.usage, fees, { ...opts, targetMarginPct: margin ?? opts.targetMarginPct }, activeSalePct),
        };
      }),
    [rows, edits, fees, opts, margin, activeSalePct],
  );
  const changes = computed.filter((c) => Object.keys(c.changed).length > 0);
  const hasInvalid = computed.some((c) => c.invalid);
  const dirty = changes.length > 0 || marginChanged;
  /** Marj geçersizken öneri gösterilmez: eski marjla hesaplanmış fiyat yanıltır. */
  const suggestion = (c: (typeof computed)[number]) => (margin === null ? null : c.pricing.recommendedPrice);
  const applicable = computed.filter((c) => suggestion(c) !== null && suggestion(c) !== c.salePrice);
  const applySuggestions = (list: typeof computed) => {
    setEdits((s) => ({ ...s, ...Object.fromEntries(list.map((c) => [cellId(c.row, "salePrice"), String(suggestion(c))])) }));
    setState({});
  };

  const save = () =>
    startTransition(async () => {
      const result = await saveSizePricesAction(
        shopId,
        changes.map((c) => ({ sizeId: c.row.sizeId, finish: c.row.finish, values: c.changed })),
        marginChanged && margin !== null ? margin : undefined,
      );
      startTransition(() => {
        setState(result);
        if (result.ok) {
          setEdits({});
          setMarginText(null);
        }
      });
    });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!hasInvalid && !marginError && dirty) save();
      }}
      data-testid="size-price-grid"
    >
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3 border-b border-line px-5 py-4">
        <div className="w-28">
          <label htmlFor="target-margin" className="mb-1 block text-sm font-medium">
            Kâr marjı (%)
          </label>
          <Input
            id="target-margin"
            inputMode="decimal"
            autoComplete="off"
            aria-describedby="target-margin-hint"
            aria-invalid={marginError !== null || undefined}
            value={marginText ?? String(opts.targetMarginPct)}
            disabled={!canEdit || !canPrice || pending}
            onChange={(e) => {
              setMarginText(e.target.value);
              setState({});
            }}
          />
        </div>
        {canEdit && canPrice && (
          <Button type="button" variant="secondary" disabled={pending || applicable.length === 0} onClick={() => applySuggestions(applicable)}>
            Önerilenleri Etsy fiyatı yap{applicable.length > 0 ? ` (${applicable.length})` : ""}
          </Button>
        )}
        <p id="target-margin-hint" className={cn("max-w-xl text-xs", marginError ? "text-burgundy" : "text-muted")} role={marginError ? "alert" : undefined}>
          {marginError ??
            `Alıcının ödediği toplamdan (ürün + kargo) maliyetler, Etsy ücretleri ve %${Math.round(fees.refundReservePct * 1000) / 10} iade payı çıkınca size kalacak oran. Önerilen fiyat buna göre hesaplanıp .99'a yukarı yuvarlanır; reklam gideri dahil değildir.`}
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[66rem] text-sm tabular-nums">
          <thead className="bg-ivory-2 text-left text-xs text-muted">
            <tr>
              <th className="px-3 pt-2" colSpan={2} />
              <th className="border-l border-line px-2 pt-2 font-medium text-charcoal" colSpan={6}>
                Üretim ve işçilik ($)
              </th>
              <th className="border-l border-line px-2 pt-2 font-medium text-charcoal" colSpan={2}>
                Kargo ($)
              </th>
              <th className="border-l border-line px-2 pt-2 font-medium text-charcoal" colSpan={2}>
                Satış fiyatı ($)
              </th>
              <th className="border-l border-line px-2 pt-2 font-medium text-charcoal" colSpan={3}>
                Sonuç
              </th>
            </tr>
            <tr className="align-bottom">
              <th className="px-3 py-2">Boy</th>
              <th className="px-2 py-2">Bitiş</th>
              {COLUMNS.map((c) => (
                <th key={c.key} title={c.full} className={cn("px-1 py-2", ["materialCost", "shippingCost", "salePrice"].includes(c.key) && "border-l border-line pl-2")}>
                  {c.label}
                </th>
              ))}
              <th className="border-l border-line px-2 py-2 text-right">Toplam maliyet</th>
              <th className="px-2 py-2 text-right">Etsy kârı</th>
              <th className="px-2 py-2 text-right">Önerilen</th>
            </tr>
          </thead>
          <tbody>
            {computed.map((c, i) => {
              const { row: r, pricing: p } = c;
              const suggested = suggestion(c);
              const first = i === 0 || rows[i - 1].sizeId !== r.sizeId;
              const name = `${r.sizeLabel} ${FINISH_SHORT[r.finish]}`;
              return (
                <tr key={`${r.sizeId}-${r.finish}`} className={cn("align-top", first && "border-t border-line")} data-price-row={`${r.sizeLabel} ${r.finish}`}>
                  <td className="whitespace-nowrap px-3 py-2 font-medium">
                    {first && (
                      <>
                        {r.sizeLabel} {!r.active && <Badge>Pasif</Badge>}
                      </>
                    )}
                  </td>
                  <td className="px-2 py-2 text-muted">{FINISH_SHORT[r.finish]}</td>
                  {COLUMNS.map((col) => {
                    const edge = ["materialCost", "shippingCost", "salePrice"].includes(col.key) && "border-l border-line pl-2";
                    if (col.key === "paintCost" && r.finish === "UNPAINTED")
                      return (
                        <td key={col.key} className="px-1 py-2 text-center text-muted">
                          —
                        </td>
                      );
                    if (col.key === "materialCost" && r.usage.hasUsage)
                      return (
                        <td key={col.key} className={cn("px-1 py-2", edge)} title="Malzeme kullanımından hesaplanır; boy ayrıntılarından değiştirin.">
                          {r.usage.total === null ? <Badge tone="amber">fiyat eksik</Badge> : usd(r.usage.total)}
                        </td>
                      );
                    const id = cellId(r, col.key);
                    const text = edits[id] ?? show(r.values[col.key]);
                    const n = parseAmount(text);
                    const bad = Number.isNaN(n);
                    return (
                      <td key={col.key} className={cn("px-1 py-1", edge)}>
                        <input
                          name={col.key}
                          inputMode="decimal"
                          autoComplete="off"
                          aria-label={`${name}: ${col.full}`}
                          aria-invalid={bad || undefined}
                          title={bad ? "Tutarı 12,50 biçiminde girin." : undefined}
                          value={text}
                          disabled={!canEdit || pending || (isPriceKey(col.key) && !canPrice)}
                          onChange={(e) => {
                            const value = e.target.value;
                            setEdits((s) => ({ ...s, [id]: value }));
                            setState({});
                          }}
                          className={cn(
                            "w-full min-w-14 rounded-md border bg-white px-1.5 py-1.5 text-right focus:border-teal focus:outline-none disabled:bg-ivory disabled:text-muted",
                            bad ? "border-burgundy" : n !== r.values[col.key] ? "border-charcoal" : "border-line",
                          )}
                        />
                      </td>
                    );
                  })}
                  <td className="border-l border-line px-2 py-2 text-right" data-total>
                    {p.totalCost === null ? <span className="text-muted">—</span> : usd(p.totalCost)}
                  </td>
                  <td className={cn("px-2 py-2 text-right", p.profit !== null && p.profit < 0 && "text-burgundy")} data-profit>
                    {p.profit !== null ? (
                      <>
                        {usd(p.profit)}
                        {p.marginPct !== null && <span className="block text-xs text-muted">%{p.marginPct}</span>}
                      </>
                    ) : p.missing.length > 0 ? (
                      <span title={`Eksik: ${p.missing.join(", ")}`}>
                        <Badge tone="amber" className="whitespace-nowrap">
                          {p.missing.length} eksik
                        </Badge>
                      </span>
                    ) : (
                      <span className="whitespace-nowrap text-muted">Fiyat yok</span>
                    )}
                  </td>
                  <td className="px-2 py-2 text-right text-muted" data-suggested>
                    {suggested !== null && suggested !== c.salePrice && canEdit && canPrice ? (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => applySuggestions([c])}
                        title="Bu fiyatı Etsy fiyatı yap"
                        aria-label={`${name}: ${usd(suggested)} önerisini Etsy fiyatı yap`}
                        className="text-teal underline underline-offset-2 hover:text-charcoal"
                      >
                        {usd(suggested)}
                      </button>
                    ) : (
                      usd(suggested)
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {canEdit && (
        <div className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t border-line bg-white px-5 py-3">
          <Button type="submit" disabled={pending || hasInvalid || marginError !== null || !dirty}>
            {pending ? "Kaydediliyor…" : "Fiyatları kaydet"}
          </Button>
          {(Object.keys(edits).length > 0 || marginText !== null) && !pending && (
            <Button type="button" variant="ghost" onClick={() => {
                setEdits({});
                setMarginText(null);
              }}
            >
              Vazgeç
            </Button>
          )}
          {hasInvalid ? (
            <p className="text-sm text-burgundy" role="alert">
              Kırmızı hücrelerde tutar geçersiz. Örnek: 12,50
            </p>
          ) : dirty && !marginError ? (
            <p className="text-sm text-muted">
              Kaydedilmemiş değişiklik: {[marginChanged && "kâr marjı", changes.length > 0 && `${changes.length} satır`].filter(Boolean).join(", ")}
            </p>
          ) : null}
          <FormStatus state={state} />
        </div>
      )}
    </form>
  );
}
