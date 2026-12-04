import { PlannedModule } from "@/components/planned-module";
import { requireUser } from "@/lib/auth/session";

export const metadata = { title: "Mockup Studio" };

export default async function Page() {
  await requireUser();
  return (
    <PlannedModule
      title={"Mockup Studio"}
      phase={4}
      summary={"İki aşamalı mockup: AI ile boş oda üretimi + orijinal desenin deterministik compositing'i."}
      scope={["Source Artwork Lock: desen asla yeniden çizilmez, genişletilmez, renklendirilmez", "Dört köşe wall plane, polygon ve mobilya (occlusion) maskeleri, fiziksel ölçek ve offset", "Perspective transform, ayrı ışık/gölge katmanı, 4:3 (3200×2400) ve 1:1 (2000×2000) export", "Kaynak hash kaydı ve ters perspektifle sadakat testi; ciddi uyumsuzlukta DRAFT"]}
      requires={["imageProvider", "imageWorker"]}
      availableNow={[]}
    />
  );
}
