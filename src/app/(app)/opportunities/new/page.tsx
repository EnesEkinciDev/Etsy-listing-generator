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
        title="Yeni ürün fikri"
        description="Fikri somut yazın (ne, kime, hangi stil) ve Pazar araştırmasındaki kanıtlara bağlayın; puan bu kanıtlardan hesaplanır."
        action={
          <Link href="/opportunities" className="text-sm text-teal hover:underline">
            ← Ürün fikirleri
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
