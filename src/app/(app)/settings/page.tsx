import { saveBrandAction } from "@/app/actions/settings";
import { VerificationBadge } from "@/components/badges";
import { SettingsNav } from "@/components/settings-nav";
import { ActionForm } from "@/components/settings-forms";
import { Card, CardHeader, Field, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { getActiveShop } from "@/lib/data/shops";

export const metadata = { title: "Ayarlar" };

export default async function BrandSettingsPage() {
  const repo = await getRepository();
  const [b, shop] = await Promise.all([repo.getBrandSettings(), getActiveShop()]);
  const figure = shop.businessType === "FIGURE_3D";
  return (
    <div className="max-w-5xl">
      <PageHeader title="Ayarlar" description="Marka, üretim ve entegrasyon ayarları." />
      <SettingsNav active="/settings" />
      <Card>
        <CardHeader title="Marka & hedefler" description={`Son güncelleme: ${new Date(b.updatedAt).toLocaleString("tr-TR")}`} />
        <div className="p-5">
          <ActionForm action={saveBrandAction}>
            <Field label="Marka adı" htmlFor="brandName">
              <Input id="brandName" name="brandName" defaultValue={b.brandName} />
            </Field>
            <Field label="Etsy mağaza adı" htmlFor="etsyShopName">
              <Input id="etsyShopName" name="etsyShopName" defaultValue={b.etsyShopName} />
            </Field>
            <div className="md:col-span-2">
              <Field label="Konumlandırma (EN)" htmlFor="positioning">
                <Textarea id="positioning" name="positioning" rows={2} defaultValue={b.positioning} />
              </Field>
            </div>
            <Field label="Günlük tam boy sipariş hedefi" htmlFor="dailyOrderTarget" hint="Aşama 1: 1–3 · Aşama 2: 5–10 · Aşama 3: 15–25">
              <Input id="dailyOrderTarget" name="dailyOrderTarget" type="number" step="0.5" min="0" defaultValue={b.dailyOrderTarget} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Minimum marj %" htmlFor="minMarginPct">
                <Input id="minMarginPct" name="minMarginPct" type="number" min="0" max="100" defaultValue={b.minMarginPct} />
              </Field>
              <Field label="Hedef marj %" htmlFor="targetMarginPct">
                <Input id="targetMarginPct" name="targetMarginPct" type="number" min="0" max="100" defaultValue={b.targetMarginPct} />
              </Field>
            </div>
            {figure ? (
              <>
                {/* Duvar kâğıdı çalışma hedefleri figür mağazasında kullanılmaz; değerler olduğu gibi korunur. */}
                <input type="hidden" name="panelWidthIn" value={b.workingTargets.panelWidthIn} />
                <input type="hidden" name="masterRepeatWidthIn" value={b.workingTargets.masterRepeatWidthIn} />
                <input type="hidden" name="masterRepeatHeightIn" value={b.workingTargets.masterRepeatHeightIn} />
                <input type="hidden" name="workingTargetsVerification" value={b.workingTargets.verification} />
              </>
            ) : (
            <div className="rounded-md border border-line p-4 md:col-span-2">
              <p className="mb-3 flex items-center gap-2 text-sm font-medium">
                Baskı çalışma hedefleri <VerificationBadge status={b.workingTargets.verification} />
              </p>
              <p className="mb-3 text-xs text-muted">
                Panel genişliği, master repeat ölçüsü ve kaynak görsel oranı farklı kavramlardır. Repeat ölçüsü her üründe ayrıca saklanır.
              </p>
              <div className="grid gap-3 md:grid-cols-4">
                <Field label="Panel genişliği (in)" htmlFor="panelWidthIn">
                  <Input id="panelWidthIn" name="panelWidthIn" type="number" step="0.01" defaultValue={b.workingTargets.panelWidthIn} />
                </Field>
                <Field label="Master repeat G (in)" htmlFor="masterRepeatWidthIn">
                  <Input id="masterRepeatWidthIn" name="masterRepeatWidthIn" type="number" step="0.01" defaultValue={b.workingTargets.masterRepeatWidthIn} />
                </Field>
                <Field label="Master repeat Y (in)" htmlFor="masterRepeatHeightIn">
                  <Input id="masterRepeatHeightIn" name="masterRepeatHeightIn" type="number" step="0.01" defaultValue={b.workingTargets.masterRepeatHeightIn} />
                </Field>
                <Field label="Doğrulama" htmlFor="workingTargetsVerification">
                  <Select id="workingTargetsVerification" name="workingTargetsVerification" defaultValue={b.workingTargets.verification}>
                    <option value="UNVERIFIED">Doğrulanmadı</option>
                    <option value="PENDING_PARTNER">Partner onayı bekliyor</option>
                    <option value="VERIFIED">Doğrulandı</option>
                  </Select>
                </Field>
              </div>
            </div>
            )}
          </ActionForm>
        </div>
      </Card>
      <Card className="mt-6">
        <CardHeader title="Marka paleti & tipografi" />
        <div className="flex flex-wrap gap-4 p-5">
          {b.palette.map((c) => (
            <div key={c.hex} className="w-32 text-xs">
              <div className="h-14 rounded border border-line" style={{ background: c.hex }} />
              <p className="mt-1 font-medium">{c.name}</p>
              <p className="font-mono text-muted">{c.hex}</p>
            </div>
          ))}
          <div className="text-sm">
            <p className="font-serif text-2xl">{b.headingFont}</p>
            <p>{b.bodyFont} — gövde metni</p>
          </div>
        </div>
      </Card>
    </div>
  );
}
