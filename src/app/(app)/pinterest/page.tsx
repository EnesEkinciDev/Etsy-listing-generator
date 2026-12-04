import { PlannedModule } from "@/components/planned-module";
import { requireUser } from "@/lib/auth/session";

export const metadata = { title: "Pinterest" };

export default async function Page() {
  await requireUser();
  return (
    <PlannedModule
      title={"Pinterest"}
      phase={6}
      summary={"Pinterest Marketing Studio: içerik paketleri, takvim, Make.com ve yayın akışı."}
      scope={["2:3 (1000×1500) kompozisyonlar; artwork lock kuralı geçerli", "UTM takibi, pano önerileri, spam önleyici tekrar kontrolü", "Product Approved → Content Approved → Scheduled → Published → Tracked"]}
      requires={["pinterest", "make"]}
      availableNow={[]}
    />
  );
}
