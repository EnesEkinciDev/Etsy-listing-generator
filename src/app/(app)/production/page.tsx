import { addCatalogItemAction, deleteCatalogItemAction, importCatalogCsvAction, verifyCatalogItemAction } from "@/app/actions/catalog";
import { VerificationBadge } from "@/components/badges";
import { CsvFields, fmtDate, IntegrationStatus, usd } from "@/components/research/shared";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { PRODUCT_TYPE_LABELS, PRODUCT_TYPES, VERIFICATION_STATUSES } from "@/lib/domain/types";

export const metadata = { title: "Baskı kataloğu" };

const VERIFICATION_LABELS = { UNVERIFIED: "Doğrulanmadı", PENDING_PARTNER: "Partner onayı bekliyor", VERIFIED: "Doğrulandı" } as const;

export default async function ProductionCatalogPage() {
  const repo = await getRepository();
  const [rows, materials] = await Promise.all([repo.list("supplierCatalog"), repo.listMaterials()]);
  const matName = new Map(materials.map((m) => [m.id, m.name]));
  const verified = rows.filter((r) => r.verification === "VERIFIED").length;
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="max-w-7xl">
      <PageHeader
        title="Baskı kataloğu"
        description="Printseekers'ın ölçü, malzeme, maliyet, kargo ve süre bilgileri. Fiyat hesabı ve baskı kontrolü buradan beslenir. Yeni teklif geldiğinde yeni satır ekleyin; eski fiyatlar geçmişte kalır."
      />
      <div className="mb-6 space-y-3">
        <Notice title="Printseekers verisi henüz doğrulanmadı">
          Bu sistemde Printseekers&apos;a ait resmî bir API bağlantısı yok ve hiçbir maliyet, ölçü veya DPI değeri önceden doldurulmadı. Baskı QC, katalogda
          doğrulanmış minimum DPI yoksa <strong>150 DPI varsayımı</strong> kullanır ve bunu açıkça &quot;VARSAYIM&quot; olarak işaretler; bu durumda dosya PRINT_APPROVED
          yapılamaz. Değerleri Printseekers teklifinden / dokümanından girip &quot;Doğrulandı&quot; olarak işaretleyin.
        </Notice>
        <IntegrationStatus keys={["printseekers"]}>Printseekers API erişimi (varsa) sağlanana kadar manuel giriş ve CSV kullanılır.</IntegrationStatus>
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Katalog satırı ekle" description="PVC-free, GREENGUARD gibi sertifikaları yalnızca ilgili malzemenin teknik belgesinde varsa girin; müşteri metnine otomatik eklenmez." />
          <div className="p-5">
            <ActionForm action={addCatalogItemAction} submitLabel="Satırı ekle" className="grid gap-3 md:grid-cols-4">
              <Field label="Tedarikçi" htmlFor="sc-sup">
                <Input id="sc-sup" name="supplier" defaultValue="Printseekers" />
              </Field>
              <Field label="Tedarikçi ürün ID" htmlFor="sc-pid">
                <Input id="sc-pid" name="supplierProductId" />
              </Field>
              <Field label="Tedarikçi malzeme ID" htmlFor="sc-mid">
                <Input id="sc-mid" name="supplierMaterialId" />
              </Field>
              <Field label="Malzeme" htmlFor="sc-mat">
                <Select id="sc-mat" name="materialId" defaultValue="">
                  <option value="">—</option>
                  {materials.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Ürün tipi" htmlFor="sc-type">
                <Select id="sc-type" name="productType" defaultValue="">
                  <option value="">—</option>
                  {PRODUCT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {PRODUCT_TYPE_LABELS[t]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Genişlik" htmlFor="sc-w">
                <Input id="sc-w" name="width" inputMode="decimal" />
              </Field>
              <Field label="Yükseklik" htmlFor="sc-h">
                <Input id="sc-h" name="height" inputMode="decimal" />
              </Field>
              <Field label="Birim" htmlFor="sc-unit">
                <Select id="sc-unit" name="unit" defaultValue="in">
                  {["in", "cm", "ft", "m"].map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Üretim maliyeti" htmlFor="sc-cost">
                <Input id="sc-cost" name="productionCost" inputMode="decimal" />
              </Field>
              <Field label="Kargo maliyeti" htmlFor="sc-ship">
                <Input id="sc-ship" name="shippingCost" inputMode="decimal" />
              </Field>
              <Field label="Para birimi" htmlFor="sc-cur">
                <Input id="sc-cur" name="currency" defaultValue="USD" maxLength={3} />
              </Field>
              <Field label="Hedef ülke" htmlFor="sc-dest">
                <Input id="sc-dest" name="destinationCountry" defaultValue="US" maxLength={2} />
              </Field>
              <Field label="Üretim süresi (gün)" htmlFor="sc-proc">
                <Input id="sc-proc" name="processingTimeDays" inputMode="numeric" />
              </Field>
              <Field label="Kargo süresi (gün)" htmlFor="sc-st">
                <Input id="sc-st" name="shippingTimeDays" inputMode="numeric" />
              </Field>
              <Field label="Üretim tesisi" htmlFor="sc-fac">
                <Input id="sc-fac" name="productionFacility" />
              </Field>
              <Field label="Minimum DPI" htmlFor="sc-dpi">
                <Input id="sc-dpi" name="minimumDpi" inputMode="numeric" />
              </Field>
              <Field label="Renk profili gereksinimi" htmlFor="sc-icc">
                <Input id="sc-icc" name="colorProfileRequirement" placeholder="sRGB / Adobe RGB / CMYK …" />
              </Field>
              <Field label="Malzeme dokümanı URL" htmlFor="sc-doc">
                <Input id="sc-doc" name="materialDocumentationUrl" type="url" />
              </Field>
              <Field label="Sertifikalar (belgeli, virgülle)" htmlFor="sc-cert">
                <Input id="sc-cert" name="certifications" />
              </Field>
              <Field label="Doğrulama durumu" htmlFor="sc-ver">
                <Select id="sc-ver" name="verification" defaultValue="UNVERIFIED">
                  {VERIFICATION_STATUSES.map((v) => (
                    <option key={v} value={v}>
                      {VERIFICATION_LABELS[v]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Doğrulama tarihi" htmlFor="sc-vd">
                <Input id="sc-vd" name="lastVerifiedAt" type="date" />
              </Field>
              <Field label="Doğrulama kaynağı" htmlFor="sc-vs">
                <Input id="sc-vs" name="verificationSource" placeholder="Printseekers teklif PDF, 2026-12-04" />
              </Field>
              <div className="md:col-span-2">
                <Field label="Teknik özellikler (metin veya JSON)" htmlFor="sc-spec">
                  <Textarea id="sc-spec" name="technicalSpecs" rows={2} />
                </Field>
              </div>
              <div className="md:col-span-2">
                <Field label="Kurulum talimatı / iade kısıtları / not" htmlFor="sc-notes">
                  <Textarea id="sc-notes" name="notes" rows={2} />
                </Field>
              </div>
            </ActionForm>
          </div>
        </Card>
        <Card>
          <CardHeader title="CSV / teklif tablosu içe aktar" description="Printseekers fiyat listesini veya teklifinizi şablona uyarlayın." />
          <div className="p-5">
            <ActionForm action={importCatalogCsvAction} submitLabel="İçe aktar" className="grid gap-4">
              <CsvFields template="supplier-catalog" />
            </ActionForm>
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader title={`Katalog (${rows.length} satır, ${verified} doğrulanmış)`} />
        {rows.length === 0 ? (
          <EmptyState title="Katalog boş">Maliyet ve teknik gereksinim girilene kadar fiyatlandırma ve baskı QC varsayımlarla çalışır ve bunu belirtir.</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
                <tr>
                  <th className="px-4 py-2">Ürün / malzeme</th>
                  <th className="px-4 py-2">Ölçü</th>
                  <th className="px-4 py-2">Maliyet + kargo</th>
                  <th className="px-4 py-2">Süre</th>
                  <th className="px-4 py-2">Teknik</th>
                  <th className="px-4 py-2">Doğrulama</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr key={r.id} className="align-top" data-catalog={r.supplierProductId ?? r.id}>
                    <td className="px-4 py-2">
                      {r.supplier} {r.supplierProductId && <span className="font-mono text-xs">{r.supplierProductId}</span>}
                      <span className="block text-xs text-muted">
                        {r.productType ? PRODUCT_TYPE_LABELS[r.productType] : "—"} · {r.materialId ? matName.get(r.materialId) ?? "?" : "malzeme yok"}
                      </span>
                      <span className="text-xs text-muted">Geçerlilik: {fmtDate(r.validFrom)}</span>
                    </td>
                    <td className="px-4 py-2">{r.width !== null ? `${r.width}${r.height !== null ? ` × ${r.height}` : ""} ${r.unit}` : "—"}</td>
                    <td className="px-4 py-2">
                      {r.currency === "USD" ? usd(r.productionCost) : `${r.productionCost ?? "—"} ${r.currency}`} +{" "}
                      {r.currency === "USD" ? usd(r.shippingCost) : `${r.shippingCost ?? "—"} ${r.currency}`}
                      <span className="block text-xs text-muted">→ {r.destinationCountry ?? "—"}</span>
                    </td>
                    <td className="px-4 py-2 text-xs">
                      Üretim {r.processingTimeDays ?? "—"} g · Kargo {r.shippingTimeDays ?? "—"} g
                    </td>
                    <td className="px-4 py-2 text-xs">
                      {r.minimumDpi ? `${r.minimumDpi} DPI` : "DPI —"} · {r.colorProfileRequirement ?? "profil —"}
                      {r.certifications.length > 0 && (
                        <span className="mt-1 flex flex-wrap gap-1">
                          {r.certifications.map((c) => (
                            <Badge key={c} tone={r.verification === "VERIFIED" ? "green" : "amber"}>
                              {c}
                            </Badge>
                          ))}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-xs">
                      <VerificationBadge status={r.verification} />
                      {r.verificationSource && <span className="block text-muted">{r.verificationSource}</span>}
                      {r.lastVerifiedAt && <span className="block text-muted">{fmtDate(r.lastVerifiedAt)}</span>}
                      {r.verification !== "VERIFIED" && (
                        <details className="mt-1">
                          <summary className="cursor-pointer text-teal">Doğrula</summary>
                          <ActionForm action={verifyCatalogItemAction.bind(null, r.id)} submitLabel="Doğrulandı olarak işaretle" className="mt-2 grid gap-2" variant="secondary">
                            <Input name="verificationSource" placeholder="Kaynak (teklif, e-posta, doküman)" required aria-label="Doğrulama kaynağı" />
                            <Input name="lastVerifiedAt" type="date" defaultValue={today} required aria-label="Doğrulama tarihi" />
                          </ActionForm>
                        </details>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <form action={deleteCatalogItemAction.bind(null, r.id)}>
                        <Button variant="ghost" className="text-xs text-burgundy">
                          Sil
                        </Button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
