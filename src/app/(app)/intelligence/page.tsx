import { PlannedModule } from "@/components/planned-module";
import { requireUser } from "@/lib/auth/session";

export const metadata = { title: "İstihbarat" };

export default async function Page() {
  await requireUser();
  return (
    <PlannedModule
      title={"İstihbarat"}
      phase={2}
      summary={"Market Intelligence, Etsy Bestseller Research, Competitor Intelligence, Pinterest Trend Discovery ve Keyword Intelligence."}
      scope={["Veri kaynağı adapter'ları: Etsy Open API v3, CSV/XLSX import (eRank, Alura, EverBee, Marmalead), Pinterest Trends, Google Trends", "Her metrik için kaynak, URL, tarih, pazar, tanım, gerçek/tahmin ve güven seviyesi", "Rakip listing snapshot'ları (zaman serisi) ve momentum hesabı; numune ve tam boy fiyatları ayrı", "RoomBloomArt başlangıç benchmark'ı + segment bazlı genişleyen rakip listesi", "Yetkisiz scraping, CAPTCHA aşma veya limit atlatma yok"]}
      requires={["etsy", "anthropic"]}
      availableNow={[]}
    />
  );
}
