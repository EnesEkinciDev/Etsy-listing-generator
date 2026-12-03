import Link from "next/link";
import { VerificationBadge } from "@/components/badges";
import { PricingCalculator } from "@/components/pricing-calculator";
import { PageHeader } from "@/components/ui";
import { getRepository } from "@/lib/data";

export const metadata = { title: "Fiyatlandırma" };

export default async function PricingPage() {
  const repo = await getRepository();
  const [fees, brand] = await Promise.all([repo.getActiveFeeSchedule(), repo.getBrandSettings()]);
  return (
    <div>
      <PageHeader
        title="Fiyatlandırma & Kârlılık"
        description={
          <>
            Bağımsız hesaplayıcı. Ürün varyasyonları için toplu hesap ürün sayfasındaki “Fiyat” sekmesindedir. Ücret tablosu: {fees.name}{" "}
            <VerificationBadge status={fees.verification} /> · Min. marj %{brand.minMarginPct} · Hedef %{brand.targetMarginPct} ·{" "}
            <Link href="/settings/production" className="text-teal underline">
              ayarlar
            </Link>
          </>
        }
      />
      <PricingCalculator />
    </div>
  );
}
