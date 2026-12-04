import Link from "next/link";
import { saveFigureSettingsAction } from "@/app/actions/figures";
import { SettingsNav } from "@/components/settings-nav";
import { ActionForm } from "@/components/settings-forms";
import { Card, CardHeader, EmptyState, Field, Input, Notice, PageHeader } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { getActiveShop } from "@/lib/data/shops";
import { DISCOUNT_GUIDANCE_URL, figureSettingsOf, saleWarnings } from "@/lib/domain/figures";

export const metadata = { title: "Figür atölyesi" };

export default async function FigureSettingsPage() {
  const shop = await getActiveShop();
  if (shop.businessType !== "FIGURE_3D")
    return (
      <div className="max-w-5xl">
        <PageHeader title="Ayarlar" />
        <SettingsNav active="/settings/figures" />
        <Card>
          <EmptyState title="Bu sekme 3D figür mağazaları içindir">
            Etkin mağaza ({shop.name}) bir duvar kâğıdı mağazası. <Link href="/settings/shops" className="underline">Mağazalar</Link> sekmesinden figür mağazasına geçin.
          </EmptyState>
        </Card>
      </div>
    );
  const repo = await getRepository();
  const s = figureSettingsOf(await repo.getBrandSettings());
  const warnings = saleWarnings(s);
  const num = (v: number | null) => (v === null ? "" : String(v));
  return (
    <div className="max-w-5xl">
      <PageHeader title="Ayarlar" description="Marka, üretim ve entegrasyon ayarları." />
      <SettingsNav active="/settings/figures" />
      <Notice tone="teal" title="Boş alan = bilinmiyor">
        Bu oranlar her varyasyonun birim maliyetini hesaplar: malzeme miktarı × birim fiyat, baskı saati × makine oranı, hazırlık ve boyama saatleri ×
        işçilik oranı, artı başarısız baskı payı ve ambalaj. Bir oran boşsa sistem 0 varsaymaz; o varyasyonun maliyeti “eksik” görünür.
      </Notice>
      {warnings.map((w) => (
        <div key={w} className="mt-4">
          <Notice title="İndirim uyarısı">
            {w}{" "}
            <a className="underline" href={DISCOUNT_GUIDANCE_URL} target="_blank" rel="noreferrer">
              Etsy rehberi
            </a>
          </Notice>
        </div>
      ))}
      <Card className="mt-6">
        <CardHeader title="Atölye maliyet oranları (USD)" />
        <div className="p-5">
          <ActionForm action={saveFigureSettingsAction} resetOnSuccess={false} className="grid gap-4 md:grid-cols-3">
            <Field label="Reçine $/ml" htmlFor="resinCostPerMl" hint="Ör. 1 L şişe $30 → 0.03">
              <Input id="resinCostPerMl" name="resinCostPerMl" type="number" step="0.0001" min="0" defaultValue={num(s.resinCostPerMl)} />
            </Field>
            <Field label="PLA $/g" htmlFor="plaCostPerGram" hint="Ör. 1 kg makara $20 → 0.02">
              <Input id="plaCostPerGram" name="plaCostPerGram" type="number" step="0.0001" min="0" defaultValue={num(s.plaCostPerGram)} />
            </Field>
            <Field label="Makine $/saat" htmlFor="machineCostPerHour" hint="Amortisman + elektrik + bakım">
              <Input id="machineCostPerHour" name="machineCostPerHour" type="number" step="0.01" min="0" defaultValue={num(s.machineCostPerHour)} />
            </Field>
            <Field label="Hazırlık işçiliği $/saat" htmlFor="prepLaborPerHour" hint="Destek sökme, yıkama/kürleme, zımpara, montaj">
              <Input id="prepLaborPerHour" name="prepLaborPerHour" type="number" step="0.01" min="0" defaultValue={num(s.prepLaborPerHour)} />
            </Field>
            <Field label="Boyama işçiliği $/saat" htmlFor="paintLaborPerHour">
              <Input id="paintLaborPerHour" name="paintLaborPerHour" type="number" step="0.01" min="0" defaultValue={num(s.paintLaborPerHour)} />
            </Field>
            <Field label="Başarısız baskı payı %" htmlFor="failureAllowancePct" hint="Malzeme + makine maliyetine eklenir">
              <Input id="failureAllowancePct" name="failureAllowancePct" type="number" step="0.1" min="0" max="100" defaultValue={num(s.failureAllowancePct)} />
            </Field>
            <Field label="Reçine üst sınırı (in)" htmlFor="resinMaxHeightIn" hint="İlan metniniz: 40 cm'e kadar reçine, üstü PLA (≈15.75 in)">
              <Input id="resinMaxHeightIn" name="resinMaxHeightIn" type="number" step="0.01" min="1" defaultValue={num(s.resinMaxHeightIn)} />
            </Field>
            <Field label="Aktif mağaza indirimi %" htmlFor="activeSalePct" hint="Kârlılık indirimli fiyattan hesaplanır. İndirim yoksa boş bırakın.">
              <Input id="activeSalePct" name="activeSalePct" type="number" step="1" min="0" max="90" defaultValue={num(s.activeSalePct)} />
            </Field>
            <Field label="İndirim başlangıcı" htmlFor="saleStartedOn" hint="Uzun süren indirim için uyarı verilir">
              <Input id="saleStartedOn" name="saleStartedOn" type="date" defaultValue={s.saleStartedOn ?? ""} />
            </Field>
          </ActionForm>
        </div>
      </Card>
    </div>
  );
}
