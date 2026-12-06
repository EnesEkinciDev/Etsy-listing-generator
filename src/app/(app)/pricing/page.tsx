import Link from "next/link";
import { VerificationBadge } from "@/components/badges";
import { PricingCalculator } from "@/components/pricing-calculator";
import { PageHeader } from "@/components/ui";
import { getRepository } from "@/lib/data";

export const metadata = { title: "Fiyat hesaplayıcı" };

export default async function PricingPage() {
  const repo = await getRepository();
  const [fees, brand] = await Promise.all([repo.getActiveFeeSchedule(), repo.getBrandSettings()]);
  return (
    <div>
      <PageHeader
        title="Fiyat hesaplayıcı"
        description={
          <>
            Maliyet ve Etsy ücretleriyle satış fiyatını ve kârı hızlıca hesaplayın. Bir ürünün tüm varyasyonlarının fiyatı ürün sayfasındaki “Fiyat” sekmesindedir. Ücret tablosu: {fees.name}{" "}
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
