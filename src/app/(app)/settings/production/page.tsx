import { saveFeeScheduleAction, saveMaterialAction, saveSizeAction } from "@/app/actions/settings";
import { setPlatformFeesFromShopAction, usePlatformFeesAction } from "@/app/actions/platform";
import { getPlatformDefault } from "@/lib/data/platform-defaults";
import { isPlatformAdmin } from "@/lib/services/applications";
import { VerificationBadge } from "@/components/badges";
import { SettingsNav } from "@/components/settings-nav";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Button, Card, CardHeader, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { SIZE_KIND_LABELS, SIZE_KINDS, type VerificationStatus } from "@/lib/domain/types";

export const metadata = { title: "Üretim & ücretler" };

function VerificationSelect({ name = "verification", value }: { name?: string; value: VerificationStatus }) {
  return (
    <Select name={name} defaultValue={value} aria-label="Doğrulama durumu">
      <option value="UNVERIFIED">Doğrulanmadı</option>
      <option value="PENDING_PARTNER">Partner onayı bekliyor</option>
      <option value="VERIFIED">Doğrulandı</option>
    </Select>
  );
}

const pct = (n: number) => Math.round(n * 100000) / 1000;

export default async function ProductionSettingsPage() {
  const repo = await getRepository();
  const [fees, materials, sizes, brand, platformFees, platformAdmin] = await Promise.all([
    repo.getActiveFeeSchedule(),
    repo.listMaterials(),
    repo.listSizes(),
    repo.getBrandSettings(),
    getPlatformDefault("FEE_SCHEDULE", "ALL"),
    isPlatformAdmin(),
  ]);
  const ownFees = brand.feeSource === "OWN" || !platformFees;
  const muralCount = sizes.filter((s) => s.kind === "MURAL").length;
  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader title="Ayarlar" />
      <SettingsNav active="/settings/production" />

      <Card>
        <CardHeader
          title={
            <span className="flex items-center gap-2">
              Etsy ücret tablosu <VerificationBadge status={fees.verification} />
              {fees.fromPlatform ? <Badge tone="teal">Platform varsayılanı</Badge> : platformFees ? <Badge tone="gold">Bu mağazaya özel</Badge> : null}
            </span>
          }
          description="Ücretler sabit kodlanmaz. Varsayılan tablo ABD'de kurulu mağaza içindir (Etsy ücret politikası, 5 Eki 2026). Offsite Ads: son 365 günde $10.000+ satıştan sonra %12'ye düşer. Etsy ücretleri değiştirirse buradan güncelleyin."
        />
        <div className="p-5">
          {fees.fromPlatform && (
            <p className="mb-4 text-sm text-muted" data-testid="fee-source">
              Bu mağaza platformun ana ücret tablosunu kullanıyor; tablo güncellenince burası da güncellenir. Aşağıdan kaydederseniz mağazaya özel tablo oluşur.
            </p>
          )}
          {!fees.fromPlatform && platformFees && (
            <form action={usePlatformFeesAction} className="mb-4 flex flex-wrap items-center gap-3 text-sm" data-testid="fee-source">
              <span className="text-muted">Bu mağaza kendi ücret tablosunu kullanıyor.</span>
              <Button variant="secondary" className="text-xs">
                Platform ücret tablosunu kullan
              </Button>
            </form>
          )}
          {platformAdmin && ownFees && (
            <ActionForm action={setPlatformFeesFromShopAction} variant="secondary" submitLabel="Bu tabloyu platform varsayılanı yap" className="mb-4 flex flex-wrap items-center gap-3">
              <span className="text-xs text-muted">Platform yöneticisi: kayıtlı tabloyu kendi tablosu olmayan bütün mağazalara uygular.</span>
            </ActionForm>
          )}
          <ActionForm action={saveFeeScheduleAction} className="grid gap-4 md:grid-cols-4">
            <Field label="Ad" htmlFor="name">
              <Input id="name" name="name" defaultValue={fees.name} />
            </Field>
            <Field label="Mağaza ülkesi" htmlFor="shopCountry">
              <Input id="shopCountry" name="shopCountry" defaultValue={fees.shopCountry} maxLength={2} />
            </Field>
            <Field label="Listing fee ($)" htmlFor="listingFee">
              <Input id="listingFee" name="listingFee" type="number" step="0.0001" defaultValue={fees.listingFee} />
            </Field>
            <Field label="Transaction fee %" htmlFor="transactionFeePct">
              <Input id="transactionFeePct" name="transactionFeePct" type="number" step="0.001" defaultValue={pct(fees.transactionFeePct)} />
            </Field>
            <Field label="Payment processing %" htmlFor="paymentProcessingPct">
              <Input id="paymentProcessingPct" name="paymentProcessingPct" type="number" step="0.001" defaultValue={pct(fees.paymentProcessingPct)} />
            </Field>
            <Field label="Payment processing sabit ($)" htmlFor="paymentProcessingFixed">
              <Input id="paymentProcessingFixed" name="paymentProcessingFixed" type="number" step="0.01" defaultValue={fees.paymentProcessingFixed} />
            </Field>
            <Field label="Regulatory fee %" htmlFor="regulatoryFeePct">
              <Input id="regulatoryFeePct" name="regulatoryFeePct" type="number" step="0.001" defaultValue={pct(fees.regulatoryFeePct)} />
            </Field>
            <Field label="Döviz dönüşümü %" htmlFor="currencyConversionPct">
              <Input id="currencyConversionPct" name="currencyConversionPct" type="number" step="0.001" defaultValue={pct(fees.currencyConversionPct)} />
            </Field>
            <Field label="Offsite Ads %" htmlFor="offsiteAdsPct">
              <Input id="offsiteAdsPct" name="offsiteAdsPct" type="number" step="0.001" defaultValue={pct(fees.offsiteAdsPct)} />
            </Field>
            <Field label="Offsite Ads üst sınırı ($/sipariş)" htmlFor="offsiteAdsCap" hint="Boş = sınır yok. ABD: $100.">
              <Input id="offsiteAdsCap" name="offsiteAdsCap" type="number" step="0.01" defaultValue={fees.offsiteAdsCap ?? ""} />
            </Field>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input type="checkbox" name="processingIncludesSalesTax" defaultChecked={fees.processingIncludesSalesTax} /> İşlem ücreti satış vergisini de kapsar (ABD)
            </label>
            <Field label="İade/değişim rezervi %" htmlFor="refundReservePct" hint="İşletme varsayımı, Etsy ücreti değil.">
              <Input id="refundReservePct" name="refundReservePct" type="number" step="0.001" defaultValue={pct(fees.refundReservePct)} />
            </Field>
            <Field label="Doğrulama" htmlFor="verification">
              <VerificationSelect value={fees.verification} />
            </Field>
            <Field label="Kaynak (URL / belge)" htmlFor="source">
              <Input id="source" name="source" defaultValue={fees.source ?? ""} />
            </Field>
          </ActionForm>
        </div>
      </Card>

      <Card>
        <CardHeader title="Malzemeler" description="Teknik iddialar (PVC-free, GREENGUARD, washable…) yalnızca onaylı belgeye bağlanarak kaydedilir; doğrulanmamış iddia müşteri açıklamasına girmez." />
        <div className="divide-y divide-line">
          {materials.map((m) => (
            <div key={m.id} className="p-5">
              <ActionForm action={saveMaterialAction} className="grid items-end gap-3 md:grid-cols-6">
                <input type="hidden" name="id" value={m.id} />
                <Field label="Malzeme" htmlFor={`name-${m.id}`}>
                  <Input id={`name-${m.id}`} name="name" defaultValue={m.name} />
                </Field>
                <Field label="Printseekers malzeme ID" htmlFor={`sid-${m.id}`}>
                  <Input id={`sid-${m.id}`} name="supplierMaterialId" defaultValue={m.supplierMaterialId ?? ""} />
                </Field>
                <Field label="Doğrulama" htmlFor={`v-${m.id}`}>
                  <VerificationSelect value={m.verification} />
                </Field>
                <Field label="İddialar (virgülle)" htmlFor={`c-${m.id}`}>
                  <Input id={`c-${m.id}`} name="claims" defaultValue={m.claims.map((c) => c.claim).join(", ")} placeholder="pvc-free, washable" />
                </Field>
                <Field label="Teknik belge" htmlFor={`d-${m.id}`}>
                  <Input id={`d-${m.id}`} name="documentRef" defaultValue={m.claims[0]?.documentRef ?? ""} placeholder="URL veya belge adı" />
                </Field>
              </ActionForm>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <CardHeader title="Ölçüler" description="Panel, rulo, numune ve mural ayrı ürün tipleridir. Eksik ölçüler tahmin edilmez." />
        {muralCount < 12 && (
          <div className="px-5 pt-4">
            <Notice title={`Mural ölçüleri eksik: ${muralCount}/12`}>
              Markanın 12 mural ölçüsünün tamamı üretim verilerinden veya onaylı tablodan girilmelidir.
            </Notice>
          </div>
        )}
        <table className="mt-2 w-full text-sm">
          <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
            <tr>
              <th className="px-4 py-2">Tür</th>
              <th className="px-4 py-2">Etiket</th>
              <th className="px-4 py-2">G × Y (in)</th>
              <th className="px-4 py-2">Kaynak</th>
              <th className="px-4 py-2">Durum</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {sizes.map((s) => (
              <tr key={s.id}>
                <td className="px-4 py-2">{SIZE_KIND_LABELS[s.kind]}</td>
                <td className="px-4 py-2">{s.label}</td>
                <td className="px-4 py-2">
                  {s.widthIn} × {s.heightIn ?? "duvar yüksekliğine göre"}
                </td>
                <td className="px-4 py-2 text-xs text-muted">{s.source ?? "—"}</td>
                <td className="px-4 py-2">
                  <VerificationBadge status={s.verification} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="border-t border-line p-5">
          <p className="mb-3 text-sm font-medium">Ölçü ekle</p>
          <ActionForm action={saveSizeAction} submitLabel="Ölçüyü ekle" className="grid items-end gap-3 md:grid-cols-6">
            <Field label="Tür" htmlFor="kind">
              <Select id="kind" name="kind" defaultValue="MURAL">
                {SIZE_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {SIZE_KIND_LABELS[k]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Etiket" htmlFor="label">
              <Input id="label" name="label" placeholder="Mural 144 × 108 in" required />
            </Field>
            <Field label="Genişlik (in)" htmlFor="widthIn">
              <Input id="widthIn" name="widthIn" type="number" step="0.01" required />
            </Field>
            <Field label="Yükseklik (in)" htmlFor="heightIn">
              <Input id="heightIn" name="heightIn" type="number" step="0.01" />
            </Field>
            <Field label="Doğrulama" htmlFor="verification">
              <VerificationSelect value="UNVERIFIED" />
            </Field>
            <Field label="Kaynak" htmlFor="source">
              <Input id="source" name="source" placeholder="Printseekers ürün tablosu" />
            </Field>
          </ActionForm>
        </div>
      </Card>
    </div>
  );
}
