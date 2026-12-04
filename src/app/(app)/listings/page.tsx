import { PlannedModule } from "@/components/planned-module";
import { requireUser } from "@/lib/auth/session";

export const metadata = { title: "İlanlar" };

export default async function Page() {
  await requireUser();
  return (
    <PlannedModule
      title={"İlanlar"}
      phase={5}
      summary={"Listing & SEO Studio, galeri planlayıcı ve validation raporu."}
      scope={["13 tag × 20 karakter, başlık ve iddia doğrulaması (motor hazır ve test edildi)", "Doğal ABD İngilizcesiyle başlık, açıklama, alt text, attribute ve kategori önerileri", "Programatik metinli teknik kartlar (ölçü, malzeme, numune rehberi)", "Etsy draft listing (OAuth + onay) veya manuel export paketi"]}
      requires={["anthropic", "etsy"]}
      availableNow={[]}
    />
  );
}
