import { PlannedModule } from "@/components/planned-module";
import { requireUser } from "@/lib/auth/session";

export const metadata = { title: "Otomasyonlar" };

export default async function Page() {
  await requireUser();
  return (
    <PlannedModule
      title={"Otomasyonlar"}
      phase={8}
      summary={"Günlük, haftalık ve aylık otomasyonlar; agent orkestrasyonu ve maliyet izleme."}
      scope={["Job log, retry, maliyet limitleri ve manuel tetikleme", "Otomasyonlar bütçeyi kendiliğinden artırmaz; yayın ve harcama kullanıcı onayı ister", "Freshness policy ve cache ile tekrar eden araştırmadan kaçınma"]}
      requires={["anthropic", "make"]}
      availableNow={[]}
    />
  );
}
