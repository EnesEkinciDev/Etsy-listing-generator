import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteTemplateAction, saveTemplateAction } from "@/app/actions/mockups";
import { GeometryEditor } from "@/components/mockup/geometry-editor";
import { Badge, Button, Card, CardHeader, PageHeader } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { sceneLabel } from "@/lib/domain/mockup-scenes";

export const metadata = { title: "Oda şablonu" };

export default async function TemplatePage({ params }: PageProps<"/mockup-studio/templates/[id]">) {
  const { id } = await params;
  const repo = await getRepository();
  const t = await repo.get("mockupTemplates", id);
  if (!t || !t.roomImagePath || !t.roomWidthPx || !t.roomHeightPx) notFound();
  const used = (await repo.list("mockupAssets", { where: { templateId: id }, limit: 1000 })).length;

  return (
    <div className="max-w-7xl">
      <PageHeader
        title={t.name ?? sceneLabel(t.scene)}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {sceneLabel(t.scene)} · {t.roomWidthPx}×{t.roomHeightPx} px
            {t.roomImageIsAiGenerated && <Badge>AI oda görseli</Badge>}
            <span className="font-mono text-xs" title={t.roomImageSha256 ?? ""}>
              SHA-256 {t.roomImageSha256?.slice(0, 12)}…
            </span>
          </span>
        }
        action={
          <Link href="/mockup-studio" className="text-sm text-teal hover:underline">
            ← Mockup stüdyosu
          </Link>
        }
      />
      <Card>
        <CardHeader
          title="Duvar düzlemi ve maskeler"
          description="Otomatik duvar algılama yok: köşeleri ve maskeleri elle belirleyin. Mobilya maskesi, duvarın önündeki objelerin desenin üstünde kalmasını sağlar."
        />
        <div className="p-5">
          <GeometryEditor
            roomUrl={`/api/mockup-templates/${t.id}/room`}
            roomW={t.roomWidthPx}
            roomH={t.roomHeightPx}
            initial={{
              name: t.name,
              scene: t.scene,
              roomSource: t.roomSource,
              wallQuad: t.wallQuad,
              wallPolygon: t.wallPolygon,
              occlusionPolygons: t.occlusionPolygons,
              wallWidthIn: t.wallWidthIn,
              wallHeightIn: t.wallHeightIn,
              wallDimsApproximate: t.wallDimsApproximate,
              notes: t.notes,
            }}
            action={saveTemplateAction.bind(null, t.id)}
          />
        </div>
      </Card>
      <div className="mt-6 flex items-center justify-between gap-3 text-xs text-muted">
        <span>{used} mockup bu şablonla üretildi. Şablon silinse de mockup&apos;lar ve şablon anlık görüntüsü korunur.</span>
        <form action={deleteTemplateAction.bind(null, t.id)}>
          <Button variant="ghost" className="text-xs text-burgundy">
            Şablonu sil
          </Button>
        </form>
      </div>
    </div>
  );
}
