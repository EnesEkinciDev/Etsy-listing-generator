import Link from "next/link";
import {
  acknowledgeFigureRiskAction,
  deleteFigureVariantAction,
  revokeFigureRiskAction,
  saveFigureSpecAction,
  saveFigureVariantAction,
} from "@/app/actions/figures";
import { VerificationBadge } from "@/components/badges";
import { CopyButton } from "@/components/design/copy-button";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, Notice, Select, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";
import {
  DESIGN_ORIGIN_LABELS,
  DESIGN_ORIGINS,
  DISCOUNT_GUIDANCE_URL,
  FINISH_LABELS,
  FIGURE_FINISHES,
  IP_CATEGORIES,
  IP_CATEGORY_LABELS,
  PHOTO_KIND_LABELS,
  PHOTO_KINDS,
  PRINT_MATERIAL_LABELS,
  computeFigureUnitCost,
  expectedMaterial,
  saleWarnings,
  type FigureVariant,
} from "@/lib/domain/figures";
import type { ProductSize } from "@/lib/domain/types";
import type { figureReadiness } from "@/lib/services/figures";

type Data = Awaited<ReturnType<typeof figureReadiness>>;

const usd = (n: number | null | undefined) => (n === null || n === undefined ? "—" : n.toLocaleString("en-US", { style: "currency", currency: "USD" }));
const val = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));

// ───────────────────────────── Kimlik & uygunluk ─────────────────────────────

export function FigureIdentityTab({ productId, data }: { productId: string; data: Data }) {
  const s = data.spec;
  const compliance = data.readiness.compliance;
  const blocking = compliance.some((i) => i.severity === "BLOCK");
  return (
    <div className="grid gap-6 xl:grid-cols-3">
      <Card className="xl:col-span-2">
        <CardHeader
          title="Figür kimliği"
          description="Tasarım kaynağı, lisans ve fikri mülkiyet durumu. İlan taslağı ve Etsy uygunluk kontrolü bu bilgilere dayanır."
        />
        <div className="p-5">
          <ActionForm action={saveFigureSpecAction.bind(null, productId)} resetOnSuccess={false}>
            <Field label="Karakter adı (EN)" htmlFor="characterName">
              <Input id="characterName" name="characterName" defaultValue={s?.characterName ?? ""} placeholder="Apollo" />
            </Field>
            <Field label="Mağaza bölümü" htmlFor="shopSection" hint="Etsy shop section, ör. Mythology & History">
              <Input id="shopSection" name="shopSection" defaultValue={s?.shopSection ?? ""} />
            </Field>
            <Field label="Tasarım kaynağı" htmlFor="designOrigin">
              <Select id="designOrigin" name="designOrigin" defaultValue={s?.designOrigin ?? "UNKNOWN"}>
                {DESIGN_ORIGINS.map((o) => (
                  <option key={o} value={o}>
                    {DESIGN_ORIGIN_LABELS[o]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Model tasarımcısı" htmlFor="designerName" hint="İlandaki “Design credit” satırında kullanılır.">
              <Input id="designerName" name="designerName" defaultValue={s?.designerName ?? ""} placeholder="CarlosE" />
            </Field>
            <Field label="Lisans adı" htmlFor="licenseName" hint="ör. Patreon merchant tier, MyMiniFactory commercial">
              <Input id="licenseName" name="licenseName" defaultValue={s?.licenseName ?? ""} />
            </Field>
            <Field label="Lisans bağlantısı" htmlFor="licenseUrl">
              <Input id="licenseUrl" name="licenseUrl" type="url" defaultValue={s?.licenseUrl ?? ""} placeholder="https://…" />
            </Field>
            <Field label="Lisans doğrulaması" htmlFor="licenseVerification" hint="Fiziksel satış ve (varsa) boyalı satışı kapsadığını okuduysanız “Doğrulandı”.">
              <Select id="licenseVerification" name="licenseVerification" defaultValue={s?.licenseVerification ?? "UNVERIFIED"}>
                <option value="UNVERIFIED">Doğrulanmadı</option>
                <option value="PENDING_PARTNER">Tasarımcı onayı bekliyor</option>
                <option value="VERIFIED">Doğrulandı</option>
              </Select>
            </Field>
            <Field label="Karakterin fikri mülkiyeti" htmlFor="ipCategory">
              <Select id="ipCategory" name="ipCategory" defaultValue={s?.ipCategory ?? "UNKNOWN"}>
                {IP_CATEGORIES.map((o) => (
                  <option key={o} value={o}>
                    {IP_CATEGORY_LABELS[o]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Seri / marka" htmlFor="franchise" hint="Yalnızca lisanslıysa başlık ve etiketlere girer.">
              <Input id="franchise" name="franchise" defaultValue={s?.franchise ?? ""} />
            </Field>
            <Field label="Hak sahibi" htmlFor="ipHolder">
              <Input id="ipHolder" name="ipHolder" defaultValue={s?.ipHolder ?? ""} />
            </Field>
            <Field label="Ürün görselleri" htmlFor="photoKind">
              <Select id="photoKind" name="photoKind" defaultValue={s?.photoKind ?? "NONE"}>
                {PHOTO_KINDS.map((o) => (
                  <option key={o} value={o}>
                    {PHOTO_KIND_LABELS[o]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Parça sayısı" htmlFor="partCount">
              <Input id="partCount" name="partCount" type="number" min="1" max="200" defaultValue={val(s?.partCount)} />
            </Field>
            <fieldset className="md:col-span-2">
              <legend className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">Sunulan bitişler</legend>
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
          {s && (
            <p className="mt-3 flex items-center gap-2 text-xs text-muted">
              Lisans: <VerificationBadge status={s.licenseVerification} />
              {s.licenseVerifiedAt && <span>{new Date(s.licenseVerifiedAt).toLocaleDateString("tr-TR")}</span>}
            </p>
          )}
        </div>
      </Card>

      <div className="space-y-6">
        <Card data-testid="figure-compliance">
          <CardHeader title="Etsy uygunluğu" description="Etsy kurallarına göre otomatik kontrol; hukuki tavsiye değildir." />
          {!s ? (
            <EmptyState title="Önce figür kimliğini kaydedin" />
          ) : compliance.length === 0 ? (
            <div className="p-5">
              <Badge tone="green">Engelleyici sorun yok</Badge>
            </div>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {compliance.map((i) => (
                <li key={`${i.key}-${i.message}`} className="px-5 py-3">
                  <Badge tone={i.severity === "BLOCK" ? "burgundy" : i.severity === "WARN" ? "amber" : "neutral"}>
                    {i.severity === "BLOCK" ? "Engelliyor" : i.acknowledged ? "Risk kabul edildi" : i.severity === "WARN" ? "Uyarı" : "Bilgi"}
                  </Badge>
                  <p className="mt-1">{i.message}</p>
                  {i.source && (
                    <a className="text-xs text-teal underline" href={i.source} target="_blank" rel="noreferrer">
                      Kaynak
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
        {s && (blocking || s.riskAcknowledgedAt) && (
          <Card>
            <CardHeader title="Risk kabulü" description="Engelleyici bir sorunla yine de yayına hazırlamak isterseniz kararınızı gerekçesiyle kaydedin." />
            <div className="p-5 text-sm">
              {s.riskAcknowledgedAt ? (
                <div className="space-y-2">
                  <p>
                    {s.riskAcknowledgedBy} · {new Date(s.riskAcknowledgedAt).toLocaleString("tr-TR")}
                  </p>
                  <p className="text-muted">{s.riskNote}</p>
                  <form action={revokeFigureRiskAction.bind(null, productId)}>
                    <Button variant="ghost" className="text-xs text-burgundy">
                      Kabulü geri al
                    </Button>
                  </form>
                </div>
              ) : (
                <ActionForm action={acknowledgeFigureRiskAction.bind(null, productId)} className="grid gap-3" submitLabel="Riski kabul et" variant="secondary">
                  <Field label="Gerekçe" htmlFor="riskNote">
                    <Textarea id="riskNote" name="riskNote" rows={3} required minLength={10} />
                  </Field>
                  <label className="flex items-start gap-2">
                    <input type="checkbox" name="confirm" className="mt-1" />
                    <span>Bu ürünün Etsy kurallarına takılabileceğini ve ilanın kaldırılabileceğini biliyorum.</span>
                  </label>
                </ActionForm>
              )}
            </div>
          </Card>
        )}
      </div>
    </div>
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
  const variants = [...data.variants].sort(
    (a, b) => (sizeById.get(a.sizeId)?.widthIn ?? 0) - (sizeById.get(b.sizeId)?.widthIn ?? 0) || a.finish.localeCompare(b.finish),
  );
  return (
    <Card>
      <CardHeader
        title="Varyasyonlar (Boy × Bitiş)"
        description={
          <>
            Her varyasyonun girdileri ayrı tutulur; maliyet{" "}
            <Link className="underline" href="/settings/figures">
              atölye oranlarıyla
            </Link>{" "}
            hesaplanır. Boş girdi tahminle doldurulmaz.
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
          <ActionForm action={saveFigureVariantAction.bind(null, productId)} submitLabel="Varyasyon ekle" className="grid gap-3 md:grid-cols-4">
            <VariantFields sizes={sizes} suggested={suggested} />
          </ActionForm>
        )}
      </div>
      {variants.length === 0 ? (
        <EmptyState title="Henüz varyasyon yok" />
      ) : (
        <ul className="divide-y divide-line text-sm">
          {variants.map((v) => {
            const size = sizeById.get(v.sizeId);
            const cost = computeFigureUnitCost(v, data.settings, size?.heightIn ?? null);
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
                    <span>Fiyat: {usd(v.price)}</span>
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

export function FigurePricingTab({ data }: { data: Data }) {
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
          description={`Minimum marj %${data.brand.minMarginPct} · Hedef marj %${data.brand.targetMarginPct} · Etsy ücretleri: ${data.fees.name}`}
        />
        {data.pricing.length === 0 ? (
          <EmptyState title="Önce varyasyon ekleyin" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
                <tr>
                  <th className="px-4 py-2">Varyasyon</th>
                  <th className="px-4 py-2">Durum</th>
                  <th className="px-4 py-2">Birim maliyet</th>
                  <th className="px-4 py-2">Normal fiyat</th>
                  <th className="px-4 py-2">Alıcının ödediği</th>
                  <th className="px-4 py-2">Katkı kârı</th>
                  <th className="px-4 py-2">Marj</th>
                  <th className="px-4 py-2">Başabaş</th>
                  <th className="px-4 py-2">Önerilen normal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.pricing.map((r) => {
                  const b = r.recommendation?.breakdownAtCurrentPrice;
                  const [tone, label] = statusLabel[r.status];
                  return (
                    <tr key={r.variantId}>
                      <td className="px-4 py-2">{r.label}</td>
                      <td className="px-4 py-2">
                        <Badge tone={tone}>{label}</Badge>
                      </td>
                      <td className="px-4 py-2">{usd(r.unitCost.total)}</td>
                      <td className="px-4 py-2">{usd(r.recommendation?.customerFacingPrice ?? null)}</td>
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
        )}
      </Card>
    </div>
  );
}

// ───────────────────────────── İlan taslağı ─────────────────────────────

export function FigureListingTab({ data }: { data: Data }) {
  const l = data.listing;
  if (!l)
    return (
      <Card>
        <EmptyState title="Önce figür kimliğini kaydedin">İlan taslağı karakter adı, bitişler, boylar ve tasarım kaynağından üretilir.</EmptyState>
      </Card>
    );
  return (
    <div className="space-y-4">
      <Notice tone="teal" title="Şablon tabanlı taslak (yayın yapılmaz)">
        Metin yalnızca kayıtlı verilerden üretilir ve doğrulanmamış iddia eklemez. Etsy&apos;ye kopyalayıp düzenleyebilirsiniz; Etsy API bağlanana kadar sistem
        ilan yayımlamaz. Claude API anahtarı girildiğinde aynı veriden daha zengin metin üretimi eklenecek.
      </Notice>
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
            <span className={c.passed ? "text-[#2e5b2b]" : "text-burgundy"}>{c.passed ? "✓" : "✗"}</span>
            <span>{c.label}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
