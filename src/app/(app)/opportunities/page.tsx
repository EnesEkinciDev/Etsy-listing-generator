import { PlannedModule } from "@/components/planned-module";
import { requireUser } from "@/lib/auth/session";

export const metadata = { title: "Fırsatlar" };

export default async function Page() {
  await requireUser();
  return (
    <PlannedModule
      title={"Fırsatlar"}
      phase={2}
      summary={"Product Opportunity Engine: 0–100 skor, ayrı Data Confidence, kanıt takibi ve üretime dönüşebilir ürün brief'i."}
      scope={["Skor motoru hazır ve test edildi (eksik veri sıfır sayılmaz, düşük güven otomatik kuyruğa girmez)", "Ağırlık ayarları ekranı ve backtesting", "Görsel ağırlıklı fırsat kartları: skor, güven, keyword, stil, rekabet, kârlılık, önerilen aksiyon", "Fırsattan tek tıkla ürün kartı + Product Brief oluşturma"]}
      requires={["anthropic"]}
      availableNow={[{"href": "/products/new", "label": "Manuel ürün oluştur"}]}
    />
  );
}
