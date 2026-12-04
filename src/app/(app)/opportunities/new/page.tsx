import Link from "next/link";
import { createOpportunityAction } from "@/app/actions/opportunities";
import { OpportunityFields } from "@/components/opportunities/opportunity-fields";
import { ActionForm } from "@/components/settings-forms";
import { Card, PageHeader } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { getActiveShop } from "@/lib/data/shops";
import { productTypesFor } from "@/lib/domain/shops";
import { loadEvidenceOptions } from "@/lib/services/evidence-options";

export const metadata = { title: "Yeni fırsat" };

export default async function NewOpportunityPage() {
  const options = await loadEvidenceOptions(await getRepository());
  return (
    <div className="max-w-5xl">
      <PageHeader
        title="Yeni ürün fırsatı"
        description="Fırsat raporu yalnızca trend listesi değildir; ürün brief'ine dönüşecek kadar somut olmalı ve kanıtlara bağlanmalıdır."
        action={
          <Link href="/opportunities" className="text-sm text-teal hover:underline">
            ← Fırsatlar
          </Link>
        }
      />
      <Card className="p-6">
        <ActionForm action={createOpportunityAction} submitLabel="Fırsatı oluştur" resetOnSuccess={false}>
          <OpportunityFields options={options} productTypes={productTypesFor((await getActiveShop()).businessType)} />
        </ActionForm>
      </Card>
    </div>
  );
}
