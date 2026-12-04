import { PlannedModule } from "@/components/planned-module";
import { requireUser } from "@/lib/auth/session";

export const metadata = { title: "Design Studio" };

export default async function Page() {
  await requireUser();
  return (
    <PlannedModule
      title={"Design Studio"}
      phase={3}
      summary={"Product Brief, prompt motoru, AI görsel sağlayıcıları, tasarım versiyonlama, seamless önizleme ve baskı kalite kontrolü."}
      scope={["Seamless (straight, half-drop, brick, engineered) ve mural iş akışları ayrı", "Half-wall, iki bölümlü, bordürlü ve stripe özel tipleri (oranlar ürüne özel)", "2×2 / 3×3 repeat önizleme, seam analizi (Python/OpenCV worker), DPI ve renk profili kontrolü", "ORIGINAL → WORKING → UPSCALED → PRINT_CANDIDATE → PRINT_APPROVED dosya zinciri"]}
      requires={["anthropic", "imageProvider", "imageWorker"]}
      availableNow={[{"href": "/products", "label": "Ürüne artwork yükle"}]}
    />
  );
}
