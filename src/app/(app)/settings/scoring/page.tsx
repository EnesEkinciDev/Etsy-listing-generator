import { saveScoreSettingsAction } from "@/app/actions/opportunities";
import { SettingsNav } from "@/components/settings-nav";
import { ActionForm } from "@/components/settings-forms";
import { Card, CardHeader, Field, Input, PageHeader } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { DEFAULT_WEIGHTS, FACTOR_LABELS, OPPORTUNITY_FACTORS, resolveScoring } from "@/lib/domain/scoring";

export const metadata = { title: "Skor ağırlıkları" };

export default async function ScoringSettingsPage() {
  const repo = await getRepository();
  const { weights, thresholds, customWeights } = resolveScoring(await repo.getBrandSettings());
  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader title="Ayarlar" />
      <SettingsNav active="/settings/scoring" />
      <Card>
        <CardHeader
          title="Product Opportunity Score ağırlıkları"
          description={`Toplam 100 olmalı. ${customWeights ? "Özel ağırlıklar kullanılıyor." : "Spec §11 başlangıç ağırlıkları kullanılıyor."} Gerçek satış verisi biriktiğinde ağırlıklar skor geçmişiyle karşılaştırılarak (backtesting) güncellenmelidir.`}
        />
        <div className="p-5">
          <ActionForm action={saveScoreSettingsAction} submitLabel="Ağırlıkları kaydet" className="grid gap-4 md:grid-cols-3" resetOnSuccess={false}>
            {OPPORTUNITY_FACTORS.map((f) => (
              <Field key={f} label={FACTOR_LABELS[f]} htmlFor={`w-${f}`} hint={`Başlangıç: ${DEFAULT_WEIGHTS[f]}`}>
                <Input id={`w-${f}`} name={f} type="number" step="0.5" min={0} max={100} defaultValue={weights[f]} required />
              </Field>
            ))}
            <Field label="Kuyruk için min. veri güveni" htmlFor="thr-conf">
              <Input id="thr-conf" name="minConfidenceForAutoQueue" type="number" min={0} max={100} defaultValue={thresholds.minConfidenceForAutoQueue} />
            </Field>
            <Field label="Kuyruk için min. veri kapsamı (%)" htmlFor="thr-cov">
              <Input id="thr-cov" name="minCoverageForAutoQueue" type="number" min={0} max={100} defaultValue={thresholds.minCoverageForAutoQueue} />
            </Field>
          </ActionForm>
        </div>
      </Card>
    </div>
  );
}
