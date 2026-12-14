import { ImageListingStudio } from "@/components/figures/image-listing";
import { Card, LinkButton, Notice, PageHeader } from "@/components/ui";
import { getTextProviderStatuses } from "@/lib/ai/text";
import { getRepository } from "@/lib/data";
import { getActiveShop } from "@/lib/data/shops";
import { playbookForShop } from "@/lib/domain/figure-playbook";
import { figureSettingsOf } from "@/lib/domain/figures";

export const metadata = { title: "Görselden ilan" };

/** Ürün kartı açmadan, yalnız görsel ve kısa bilgiyle figür ilanı taslağı. */
export default async function ImageListingPage() {
  const repo = await getRepository();
  const shop = await getActiveShop();
  if (shop.businessType !== "FIGURE_3D") {
    return (
      <div className="max-w-3xl">
        <PageHeader title="Görselden ilan" />
        <Notice title="Yalnız 3D figür mağazalarında">Bu sayfa figür ilanları içindir. Duvar kâğıdı ilanları ürün kartından hazırlanır.</Notice>
      </div>
    );
  }
  const [brand, providers] = await Promise.all([repo.getBrandSettings(), getTextProviderStatuses()]);
  const profile = playbookForShop(shop.name, figureSettingsOf(brand).playbookVersion);
  const aiProviders = providers.filter((p) => p.configured && p.vision).map((p) => p.label);
  return (
    <div className="max-w-7xl">
      <PageHeader
        title="Görselden ilan"
        description="Ürün eklemeden figür görsellerini yükleyin, bildiklerinizi yazın; kural setine göre KISA İLAN, YENİ İLAN, alt text veya galeri planı hazırlanır. Hiçbir şey kaydedilmez veya yayımlanmaz."
        action={
          <LinkButton href="/products/new" variant="secondary">
            Ürün kartı aç
          </LinkButton>
        }
      />
      <Card className="p-5">
        <ImageListingStudio profile={profile} aiProviders={aiProviders} />
      </Card>
    </div>
  );
}
