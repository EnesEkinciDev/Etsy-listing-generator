import Link from "next/link";
import {
  addAllFigureVariantsAction,
  clearFigureListingAiAction,
  deleteFigureVariantAction,
  generateFigureListingWithAiAction,
  saveFigureSpecAction,
  saveFigureVariantAction,
  saveVariantPricesAction,
} from "@/app/actions/figures";
import type { TextProviderStatus } from "@/lib/ai/text";
import { CopyButton } from "@/components/design/copy-button";
import { FigureCommandPanel } from "@/components/figures/figure-commands";
import { figurePromptInputs, playbookForShop } from "@/lib/domain/figure-playbook";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, Notice, Select } from "@/components/ui";
import { cn } from "@/lib/cn";
import {
  DISCOUNT_GUIDANCE_URL,
  FINISH_LABELS,
  FIGURE_FINISHES,
  FIGURE_KIND_LABELS,
  FIGURE_KINDS,
  figureKindOf,
  PRINT_MATERIAL_LABELS,
  expectedMaterial,
  saleWarnings,
  type FigureVariant,
} from "@/lib/domain/figures";
import type { ProductSize } from "@/lib/domain/types";
import type { figureReadiness } from "@/lib/services/figures";

type Data = Awaited<ReturnType<typeof figureReadiness>>;

const usd = (n: number | null | undefined) => (n === null || n === undefined ? "—" : n.toLocaleString("en-US", { style: "currency", currency: "USD" }));
const val = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));

// ───────────────────────────── Figür bilgisi ─────────────────────────────

export function FigureIdentityTab({ productId, data, shopName }: { productId: string; data: Data; shopName?: string }) {
  const s = data.spec;
  const sections = playbookForShop(shopName).sections;
  return (
    <Card className="max-w-4xl">
      <CardHeader
        title="Figür bilgisi"
        description="İlan taslağı ve rakip araştırması bu bilgilere dayanır. Lisans bilgisi istenmez."
      />
      <div className="p-5">
        <ActionForm action={saveFigureSpecAction.bind(null, productId)} resetOnSuccess={false}>
          <Field label="Figür çeşidi" htmlFor="kind" hint="Başlık, etiket ve Shopify ürün türü buna göre yazılır.">
            <Select id="kind" name="kind" defaultValue={figureKindOf(s)}>
              {FIGURE_KINDS.map((k) => (
                <option key={k} value={k}>
                  {FIGURE_KIND_LABELS[k]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Karakter adı (EN)" htmlFor="characterName">
            <Input id="characterName" name="characterName" defaultValue={s?.characterName ?? ""} placeholder="Apollo" />
          </Field>
          <Field label="Seri / oyun" htmlFor="franchise" hint="Rakip araştırmasında kullanılır; Etsy marka kuralı nedeniyle başlık ve etiketlere eklenmez.">
            <Input id="franchise" name="franchise" defaultValue={s?.franchise ?? ""} />
          </Field>
          <Field
            label="Mağaza bölümü"
            htmlFor="shopSection"
            hint={sections.length ? "Mağazanın 12 bölümünden birini seçin (her ilanın en çok bir bölümü olur). Özel sipariş: Custom Orders." : "Etsy shop section, ör. Mythology & History"}
          >
            <Input id="shopSection" name="shopSection" defaultValue={s?.shopSection ?? ""} list={sections.length ? "figure-sections" : undefined} />
            {sections.length > 0 && (
              <datalist id="figure-sections">
                {sections.map((x) => (
                  <option key={x.id} value={x.name}>
                    {x.id}
                  </option>
                ))}
              </datalist>
            )}
          </Field>
          <Field label="Model tasarımcısı (isteğe bağlı)" htmlFor="designerName" hint="Doluysa ilanda “3D model designed by …” satırı eklenir.">
            <Input id="designerName" name="designerName" defaultValue={s?.designerName ?? ""} />
          </Field>
          <Field label="Parça sayısı" htmlFor="partCount">
            <Input id="partCount" name="partCount" type="number" min="1" max="200" defaultValue={val(s?.partCount)} />
          </Field>
          <fieldset className="md:col-span-2">
            <legend className="mb-1 text-[13px] font-medium text-charcoal">Sunulan bitişler</legend>
            <div className="flex flex-wrap gap-4 text-sm">
              {FIGURE_FINISHES.map((f) => (
                <label key={f} className="flex items-center gap-2">
                  <input type="checkbox" name="finishes" value={f} defaultChecked={s ? s.finishes.includes(f) : true} /> {FINISH_LABELS[f]}
                </label>
              ))}
              <label className="flex items-center gap-2">
                <input type="checkbox" name="requiresAssembly" defaultChecked={s?.requiresAssembly ?? false} /> Montaj gerekir
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" name="matureContent" defaultChecked={s?.matureContent ?? false} /> Yetişkin temalı içerik
              </label>
            </div>
          </fieldset>
        </ActionForm>
      </div>
    </Card>
  );
}

// ───────────────────────────── Varyasyonlar ─────────────────────────────

function VariantFields({ sizes, v, suggested }: { sizes: ProductSize[]; v?: FigureVariant; suggested?: string }) {
  return (
    <>
      {v && <input type="hidden" name="variantId" value={v.id} />}
      <Field label="Boy" htmlFor={`sizeId-${v?.id ?? "new"}`}>
        <Select id={`sizeId-${v?.id ?? "new"}`} name="sizeId" defaultValue={v?.sizeId} required>
          {sizes.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Bitiş" htmlFor={`finish-${v?.id ?? "new"}`}>
        <Select id={`finish-${v?.id ?? "new"}`} name="finish" defaultValue={v?.finish ?? "UNPAINTED"}>
          {FIGURE_FINISHES.map((f) => (
            <option key={f} value={f}>
              {FINISH_LABELS[f]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Baskı malzemesi" htmlFor={`printMaterial-${v?.id ?? "new"}`} hint={suggested}>
        <Select id={`printMaterial-${v?.id ?? "new"}`} name="printMaterial" defaultValue={v?.printMaterial ?? ""}>
          <option value="">— Seçilmedi —</option>
          <option value="RESIN">{PRINT_MATERIAL_LABELS.RESIN}</option>
          <option value="PLA">{PRINT_MATERIAL_LABELS.PLA}</option>
        </Select>
      </Field>
      <Field label="Malzeme miktarı (ml / g)" htmlFor={`materialQty-${v?.id ?? "new"}`}>
        <Input id={`materialQty-${v?.id ?? "new"}`} name="materialQty" type="number" step="0.1" min="0" defaultValue={val(v?.materialQty)} placeholder="bilinmiyor" />
      </Field>
      <Field label="Baskı süresi (saat)" htmlFor={`printHours-${v?.id ?? "new"}`}>
        <Input id={`printHours-${v?.id ?? "new"}`} name="printHours" type="number" step="0.1" min="0" defaultValue={val(v?.printHours)} />
      </Field>
      <Field label="Hazırlık (saat)" htmlFor={`prepHours-${v?.id ?? "new"}`}>
        <Input id={`prepHours-${v?.id ?? "new"}`} name="prepHours" type="number" step="0.1" min="0" defaultValue={val(v?.prepHours)} />
      </Field>
      <Field label="Boyama (saat, boyalıda)" htmlFor={`paintHours-${v?.id ?? "new"}`}>
        <Input id={`paintHours-${v?.id ?? "new"}`} name="paintHours" type="number" step="0.1" min="0" defaultValue={val(v?.paintHours)} />
      </Field>
      <Field label="Ek malzeme $" htmlFor={`extraCost-${v?.id ?? "new"}`}>
        <Input id={`extraCost-${v?.id ?? "new"}`} name="extraCost" type="number" step="0.01" min="0" defaultValue={val(v?.extraCost)} />
      </Field>
      <Field label="Ambalaj $" htmlFor={`packagingCost-${v?.id ?? "new"}`}>
        <Input id={`packagingCost-${v?.id ?? "new"}`} name="packagingCost" type="number" step="0.01" min="0" defaultValue={val(v?.packagingCost)} />
      </Field>
      <Field label="Kargo etiketi $ (sizin ödediğiniz)" htmlFor={`shippingCost-${v?.id ?? "new"}`}>
        <Input id={`shippingCost-${v?.id ?? "new"}`} name="shippingCost" type="number" step="0.01" min="0" defaultValue={val(v?.shippingCost)} />
      </Field>
      <Field label="Alıcıdan alınan kargo $" htmlFor={`shippingCharged-${v?.id ?? "new"}`} hint="Ücretsiz kargoda 0">
        <Input id={`shippingCharged-${v?.id ?? "new"}`} name="shippingCharged" type="number" step="0.01" min="0" defaultValue={val(v?.shippingCharged)} />
      </Field>
      <Field label="Normal fiyat $" htmlFor={`price-${v?.id ?? "new"}`} hint="İndirim öncesi">
        <Input id={`price-${v?.id ?? "new"}`} name="price" type="number" step="0.01" min="0" defaultValue={val(v?.price)} />
      </Field>
      <Field label="Maliyet kaynağı" htmlFor={`costSource-${v?.id ?? "new"}`}>
        <Input id={`costSource-${v?.id ?? "new"}`} name="costSource" defaultValue={v?.costSource ?? ""} placeholder="Chitubox tahmini, tartım…" />
      </Field>
    </>
  );
}

export function FigureVariantsTab({ productId, data }: { productId: string; data: Data }) {
  const sizes = data.sizes.filter((s) => s.kind === "FIGURE_HEIGHT" && s.active).sort((a, b) => a.widthIn - b.widthIn);
  const sizeById = new Map(data.sizes.map((s) => [s.id, s]));
  const rule = data.settings.resinMaxHeightIn;
  const suggested = rule === null ? undefined : `Mağaza kuralı: ${rule} in'e kadar reçine, üstü PLA.`;
  const variants = [...data.rawVariants].sort(
    (a, b) => (sizeById.get(a.sizeId)?.widthIn ?? 0) - (sizeById.get(b.sizeId)?.widthIn ?? 0) || a.finish.localeCompare(b.finish),
  );
  return (
    <Card>
      <CardHeader
        title="Varyasyonlar (Boy × Bitiş)"
        description={
          <>
            Boş bıraktığınız maliyet, kargo ve fiyat{" "}
            <Link className="underline" href="/sizes">
              Fiyat & maliyet
            </Link>{" "}
            tablosundan gelir. Bu figüre özel miktar ve süre girerseniz maliyet{" "}
            <Link className="underline" href="/settings/figures">
              atölye oranlarıyla
            </Link>{" "}
            hesaplanır.
          </>
        }
      />
      <div className="border-b border-line p-5">
        {sizes.length === 0 ? (
          <Notice title="Figür boyu tanımlı değil">
            <Link className="underline" href="/settings/production">
              Ayarlar → Üretim
            </Link>{" "}
            sekmesinden “Figür yüksekliği” türünde boy ekleyin.
          </Notice>
        ) : (
          <div className="space-y-4">
            <ActionForm action={addAllFigureVariantsAction.bind(null, productId)} submitLabel="Bütün boyları ekle" className="block">
              <p className="mb-3 text-sm text-muted">Etkin boyların hepsi, bu figürün sunduğu bitişlerle eklenir; fiyatları tablodan gelir.</p>
            </ActionForm>
            <details>
              <summary className="cursor-pointer text-sm text-teal">Tek varyasyon ekle</summary>
              <div className="mt-3">
                <ActionForm action={saveFigureVariantAction.bind(null, productId)} submitLabel="Varyasyon ekle" className="grid gap-3 md:grid-cols-4">
                  <VariantFields sizes={sizes} suggested={suggested} />
                </ActionForm>
              </div>
            </details>
          </div>
        )}
      </div>
      {variants.length === 0 ? (
        <EmptyState title="Henüz varyasyon yok" />
      ) : (
        <ul className="divide-y divide-line text-sm">
          {variants.map((v) => {
            const size = sizeById.get(v.sizeId);
            const { unitCost: cost, variant: effective, fromTable } = data.resolved.get(v.id)!;
            const exp = expectedMaterial(size?.heightIn ?? null, data.settings);
            return (
              <li key={v.id} className="px-5 py-3" data-variant={`${size?.label} ${v.finish}`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="font-medium">
                    {size?.label ?? "?"} · {FINISH_LABELS[v.finish]}
                    {v.printMaterial && <span className="ml-2 text-xs text-muted">{PRINT_MATERIAL_LABELS[v.printMaterial]}</span>}
                    {exp && v.printMaterial && v.printMaterial !== exp && <Badge tone="amber" className="ml-2">Kural dışı malzeme</Badge>}
                  </span>
                  <span className="flex items-center gap-4">
                    <span>
                      Birim maliyet: <strong>{usd(cost.total)}</strong>
                    </span>
                    <span>
                      Fiyat: {usd(effective.price)}
                      {fromTable.price && <span className="ml-1 text-xs text-muted">(tablodan)</span>}
                    </span>
                    <form action={deleteFigureVariantAction.bind(null, productId, v.id)}>
                      <Button variant="ghost" className="text-xs text-burgundy">
                        Sil
                      </Button>
                    </form>
                  </span>
                </div>
                {cost.missing.length > 0 && <p className="mt-1 text-xs text-burgundy">Eksik: {cost.missing.join(", ")}</p>}
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs text-teal">Maliyet dökümü ve düzenle</summary>
                  <table className="mt-2 w-full max-w-md text-xs">
                    <tbody>
                      {cost.lines.map((l) => (
                        <tr key={l.key}>
                          <td className="py-0.5 text-muted">{l.label}</td>
                          <td className={cn("py-0.5 text-right", l.amount === null && "text-burgundy")}>{l.amount === null ? "eksik" : usd(l.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {cost.notes.map((n) => (
                    <p key={n} className="mt-1 text-xs text-muted">
                      {n}
                    </p>
                  ))}
                  <div className="mt-3">
                    <ActionForm action={saveFigureVariantAction.bind(null, productId)} submitLabel="Güncelle" className="grid gap-3 md:grid-cols-4" resetOnSuccess={false} variant="secondary">
                      <VariantFields sizes={sizes} v={v} suggested={suggested} />
                    </ActionForm>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

// ───────────────────────────── Fiyat ─────────────────────────────

export function FigurePricingTab({ productId, data }: { productId: string; data: Data }) {
  const rawById = new Map(data.rawVariants.map((v) => [v.id, v]));
  const statusLabel = {
    OK: ["green", "Uygun"],
    MISSING_COST: ["amber", "Maliyet eksik"],
    NEGATIVE: ["burgundy", "Negatif kâr"],
    BELOW_MIN_MARGIN: ["burgundy", "Min. marj altı"],
    NO_PRICE: ["amber", "Fiyat yok"],
  } as const;
  const sale = data.settings.activeSalePct;
  const warnings = saleWarnings(data.settings);
  return (
    <div className="space-y-4">
      {sale ? (
        <Notice tone="teal" title={`Mağazada %${sale} indirim uygulanıyor`}>
          Kâr ve marj, alıcının ödediği indirimli fiyattan hesaplanır. “Önerilen normal fiyat”, bu indirim sürerken hedef marjı koruyan fiyattır.
        </Notice>
      ) : null}
      {warnings.map((w) => (
        <Notice key={w} title="Kalıcı indirim riski">
          {w}{" "}
          <a className="underline" href={DISCOUNT_GUIDANCE_URL} target="_blank" rel="noreferrer">
            Etsy rehberi
          </a>
        </Notice>
      ))}
      {data.fees.verification !== "VERIFIED" && <Notice title="Ücret tablosu doğrulanmadı">Hesaplar doğrulanmamış Etsy oranlarıyla yapılıyor.</Notice>}
      <Card>
        <CardHeader
          title="Varyasyon bazında kârlılık"
          description={`Minimum marj %${data.brand.minMarginPct} · Hedef marj %${data.brand.targetMarginPct} · Etsy ücretleri: ${data.fees.name}. Gri değer Fiyat & maliyet tablosundan gelir; üzerine yazarsanız yalnızca bu figür için geçerli olur.`}
        />
        {data.pricing.length === 0 ? (
          <EmptyState title="Önce varyasyon ekleyin" />
        ) : (
          <ActionForm action={saveVariantPricesAction.bind(null, productId)} submitLabel="Bu figürün fiyatlarını kaydet" resetOnSuccess={false} className="block [&>div:last-child]:p-5">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-ivory-2 text-left text-[13px] text-muted">
                <tr>
                  <th className="px-4 py-2">Varyasyon</th>
                  <th className="px-4 py-2">Durum</th>
                  <th className="px-4 py-2">Birim maliyet</th>
                  <th className="px-4 py-2">Normal fiyat $</th>
                  <th className="px-4 py-2">Ödenen kargo $</th>
                  <th className="px-4 py-2">Alınan kargo $</th>
                  <th className="px-4 py-2">Alıcının ödediği</th>
                  <th className="px-4 py-2">Katkı kârı</th>
                  <th className="px-4 py-2">Marj</th>
                  <th className="px-4 py-2">Başabaş</th>
                  <th className="px-4 py-2">Önerilen normal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.pricing.map((r) => {
                  const raw = rawById.get(r.variantId);
                  const effective = data.resolved.get(r.variantId)!.variant;
                  const b = r.recommendation?.breakdownAtCurrentPrice;
                  const [tone, label] = statusLabel[r.status];
                  return (
                    <tr key={r.variantId}>
                      <td className="px-4 py-2">{r.label}</td>
                      <td className="px-4 py-2">
                        <Badge tone={tone}>{label}</Badge>
                      </td>
                      <td className="px-4 py-2">{usd(r.unitCost.total)}</td>
                      {(["price", "shippingCost", "shippingCharged"] as const).map((k) => (
                        <td key={k} className="px-2 py-1">
                          <Input
                            name={`${k}:${r.variantId}`}
                            type="number"
                            step="0.01"
                            min="0"
                            className="min-w-24 px-2 py-1.5 text-right"
                            aria-label={`${r.label}: ${{ price: "normal fiyat", shippingCost: "ödenen kargo", shippingCharged: "alınan kargo" }[k]}`}
                            defaultValue={val(raw?.[k])}
                            placeholder={val(effective[k])}
                          />
                        </td>
                      ))}
                      <td className="px-4 py-2">{usd(r.salePrice)}</td>
                      <td className={cn("px-4 py-2", b && b.contributionProfit < 0 && "text-burgundy")}>{usd(b?.contributionProfit)}</td>
                      <td className="px-4 py-2">{b?.contributionMarginPct === null || !b ? "—" : `%${b.contributionMarginPct}`}</td>
                      <td className="px-4 py-2">{usd(r.recommendation?.breakEvenPrice)}</td>
                      <td className="px-4 py-2 font-medium">{usd(r.recommendation?.recommendedRegularPrice)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </ActionForm>
        )}
      </Card>
    </div>
  );
}

// ───────────────────────────── İlan taslağı ─────────────────────────────

export function FigureListingTab({ productId, data, providers, shopName }: { productId: string; data: Data; providers: TextProviderStatus[]; shopName?: string }) {
  const l = data.listing;
  if (!l)
    return (
      <Card>
        <EmptyState title="Önce figür kimliğini kaydedin">İlan taslağı karakter adı, bitişler, boylar ve tasarım kaynağından üretilir.</EmptyState>
      </Card>
    );
  const ai = data.ai;
  const profile = playbookForShop(shopName, data.settings.playbookVersion);
  const sizeById = new Map(data.sizes.map((z) => [z.id, z]));
  const commandInputs = figurePromptInputs(
    {
      product: data.listingContext?.product ?? { name: l.title },
      spec: data.spec,
      sizes: data.listingContext?.sizes ?? [],
      finishes: data.listingContext?.finishes ?? [],
      priceRows: data.variants
        .filter((v) => v.active)
        .map((v) => ({ finish: v.finish, sizeLabel: sizeById.get(v.sizeId)?.label ?? "?", heightIn: sizeById.get(v.sizeId)?.heightIn ?? null, price: v.price, currency: v.currency })),
      listing: { title: l.title, tags: l.tags, description: l.description },
    },
    profile,
  );
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title={ai ? "AI ile oluşturulan ilan" : "Şablon tabanlı taslak"}
          description={
            ai
              ? `${ai.provider} / ${ai.model} · ${new Date(ai.updatedAt).toLocaleString("tr-TR")}. Figür bilgisi veya varyasyonlar değiştiyse yeniden oluşturun.`
              : "Metin yalnızca kayıtlı verilerden üretilir ve doğrulanmamış iddia eklemez."
          }
          action={
            <div className="flex flex-wrap items-center gap-3">
              {providers.length > 0 && (
                <ActionForm action={generateFigureListingWithAiAction.bind(null, productId)} submitLabel={ai ? "AI ile yeniden oluştur" : "AI ile oluştur"} className="flex items-center gap-3" resetOnSuccess={false}>
                  {null}
                </ActionForm>
              )}
              {ai && (
                <form action={clearFigureListingAiAction.bind(null, productId)}>
                  <Button variant="ghost" className="text-xs">
                    Şablona dön
                  </Button>
                </form>
              )}
            </div>
          }
        />
        <div className="px-5 py-3 text-xs text-muted" data-testid="figure-ai-providers">
          {providers.length === 0 ? (
            <>
              AI metin sağlayıcısı bağlı değil. <Link href="/settings/integrations" className="text-teal hover:underline">Ayarlar → Entegrasyonlar</Link>&apos;dan ücretsiz Google Gemini
              anahtarı eklendiğinde “AI ile oluştur” açılır.
            </>
          ) : (
            <>
              AI sırası: {providers.map((p) => `${p.label} (${p.model})`).join(" → ")}. AI başlığı, 13 etiketi ve açıklamanın giriş paragrafını yazar; ürün detayları,
              boylar, malzemeler ve bakım bölümleri kayıtlı veriden gelir. Talimat menüdeki AI promptları sayfasından düzenlenir. Etsy API bağlanana kadar
              sistem ilan yayımlamaz; metni kopyalayıp Etsy&apos;ye yapıştırın.
            </>
          )}
        </div>
        {ai && ai.notes.length > 0 && (
          <ul className="list-disc border-t border-line py-3 pl-10 pr-5 text-xs text-muted">
            {ai.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        )}
      </Card>
      {l.problems.length > 0 && (
        <Notice title="Kontrol edilecekler">
          <ul className="list-disc pl-5">
            {l.problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </Notice>
      )}
      <Card>
        <CardHeader title="Başlık" description={`${[...l.title].length}/140 karakter`} action={<CopyButton text={l.title} />} />
        <p className="p-5 text-sm" data-testid="listing-title">
          {l.title}
        </p>
      </Card>
      <Card>
        <CardHeader title="Etiketler" description={`${l.tags.length}/13`} action={<CopyButton text={l.tags.join(", ")} />} />
        <div className="flex flex-wrap gap-2 p-5">
          {l.tags.map((t) => (
            <Badge key={t}>
              {t} <span className="ml-1 text-muted">{[...t].length}</span>
            </Badge>
          ))}
        </div>
      </Card>
      <Card>
        <CardHeader title="Açıklama" action={<CopyButton text={l.description} />} />
        <pre className="whitespace-pre-wrap p-5 font-sans text-sm">{l.description}</pre>
      </Card>
      <Card>
        <CardHeader
          title="Claude komutları (kural seti)"
          description="Bir komut seçin: sistem mesajı, yalnız o komut ve bu ürünün kayıtlı verisi tek metin olur. Kopyalayıp Claude'a yapıştırın; görselleri ayrıca ekleyin. Sürüm AI promptları sayfasından seçilir."
          action={<Badge tone="teal">{profile.profile} · {profile.version}</Badge>}
        />
        <FigureCommandPanel profile={profile} inputs={commandInputs} />
      </Card>
      <Card>
        <CardHeader title="Malzemeler (Etsy materials)" />
        <p className="p-5 text-sm">{l.materials.join(", ") || "—"}</p>
      </Card>
    </div>
  );
}

// ───────────────────────────── Hazırlık özeti ─────────────────────────────

export function FigureReadinessCard({ data }: { data: Data }) {
  return (
    <Card className="p-5 text-sm">
      <p className="mb-2 font-medium">Yayına hazırlık</p>
      <ul className="space-y-1">
        {data.readiness.checks.map((c) => (
          <li key={c.key} className="flex items-start gap-2">
            <span className={c.passed ? "text-ok" : "text-burgundy"}>{c.passed ? "✓" : "✗"}</span>
            <span>{c.label}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
