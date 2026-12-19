import { ImageListingStudio } from "@/components/figures/image-listing";
import { WallpaperQuickListingStudio } from "@/components/listings/wallpaper-quick-listing";
import { Card, LinkButton, PageHeader } from "@/components/ui";
import { getTextProviderStatuses } from "@/lib/ai/text";
import { getRepository } from "@/lib/data";
import { getActiveShop } from "@/lib/data/shops";
import { playbookForShop } from "@/lib/domain/figure-playbook";
import { figureSettingsOf } from "@/lib/domain/figures";
import { wallpaperPlaybook } from "@/lib/domain/wallpaper-playbook";
import { wallpaperCatalogOf } from "@/lib/domain/wallpaper-quick-listing";

export const metadata = { title: "İlan oluştur" };
// Görselli tam ilan AI çağrısı uzun sürebilir (Server Action bu sayfanın süre sınırını kullanır).
export const maxDuration = 300;

/**
 * Ürün kartı açmadan görselden ilan: her iki iş modelinde de görseller (AI inceler) + isteğe bağlı
 * kısa bilgiyle mağazanın kural setine göre ilan promptu / AI taslağı. Hiçbir şey kaydedilmez veya yayımlanmaz.
 */
export default async function QuickListingPage() {
  const repo = await getRepository();
  const shop = await getActiveShop();
  const [brand, providers, allSizes, materials] = await Promise.all([repo.getBrandSettings(), getTextProviderStatuses(), repo.listSizes(), repo.listMaterials()]);
  // Figür boy listesi (Boyutlar & maliyet): etkin boylar küçükten büyüğe, formda seçilebilir
  const sizeOptions = allSizes
    .filter((s) => s.kind === "FIGURE_HEIGHT" && s.active)
    .sort((a, b) => a.widthIn - b.widthIn)
    .map((s) => s.label);
  const visionProviders = providers.filter((p) => p.configured && p.vision).map((p) => p.label);
  const figure = shop.businessType === "FIGURE_3D";
  // Duvar kâğıdı ölçü ve malzeme listesi (Baskı kataloğu): etkin olanlar formda seçilebilir
  const catalog = wallpaperCatalogOf(allSizes, materials);

  return (
    <div className="max-w-7xl">
      <PageHeader
        title="İlan oluştur"
        description={
          figure
            ? "Ürün eklemeden figür ilanı: görselleri yükleyin, bildiklerinizi ekleyin; AI görselleri inceleyip kural setine göre KISA İLAN, YENİ İLAN, alt text veya galeri planı hazırlar. Hiçbir şey kaydedilmez veya yayımlanmaz."
            : "Ürün eklemeden duvar kâğıdı ilanı: desen veya mockup görsellerini yükleyin; AI görselleri inceleyip Vesper Fern kural setine göre tam ilan, etiketler veya denetim hazırlar. Hiçbir şey kaydedilmez veya yayımlanmaz."
        }
        action={
          <LinkButton href="/products/new" variant="secondary">
            Ürün kartı aç
          </LinkButton>
        }
      />
      <Card className="p-5">
        {figure ? (
          <ImageListingStudio profile={playbookForShop(shop.name, figureSettingsOf(brand).playbookVersion)} visionProviders={visionProviders} sizeOptions={sizeOptions} />
        ) : (
          <WallpaperQuickListingStudio version={wallpaperPlaybook(brand.wallpaperPlaybookVersion).version} visionProviders={visionProviders} catalog={catalog} />
        )}
      </Card>
    </div>
  );
}
