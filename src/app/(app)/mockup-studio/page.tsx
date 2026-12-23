import Link from "next/link";
import { createTemplateAction } from "@/app/actions/mockups";
import { StatusBadge } from "@/components/badges";
import { CopyButton } from "@/components/design/copy-button";
import { IntegrationStatus } from "@/components/research/shared";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, LinkButton, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { ROOM_SOURCE_LABELS, ROOM_SOURCES } from "@/lib/domain/mockup-records";
import { detectStyleProfile, generateRoomPrompt, MOCKUP_FORMATS, SCENES, sceneLabel, STYLE_PROFILES, suggestScenes, type MockupFormat, type SceneKey } from "@/lib/domain/mockup-scenes";
import { isWallpaperType } from "@/lib/domain/shops";
import { PRODUCT_TYPE_LABELS } from "@/lib/domain/types";

export const metadata = { title: "Mockup stüdyosu" };

export default async function MockupStudioPage({ searchParams }: PageProps<"/mockup-studio">) {
  const sp = await searchParams;
  const repo = await getRepository();
  const [products, templates, mockups] = await Promise.all([repo.listProducts({}), repo.list("mockupTemplates", { limit: 500 }), repo.list("mockupAssets", { limit: 2000 })]);
  const active = products.filter((p) => p.status !== "ARCHIVED" && isWallpaperType(p.productType) && p.productType !== "SAMPLE");
  const usage = new Map<string, Set<string>>();
  for (const m of mockups) if (m.templateId && m.status !== "ARCHIVED") (usage.get(m.templateId) ?? usage.set(m.templateId, new Set()).get(m.templateId)!).add(m.productId);

  // Aşama 1 prompt üretici (GET parametreleriyle)
  const promptProduct = active.find((p) => p.id === sp.product) ?? null;
  const suggestions = promptProduct ? suggestScenes(promptProduct) : [];
  const scene = (SCENES.some((s) => s.key === sp.scene) ? sp.scene : suggestions[0]?.scene) as SceneKey | undefined;
  const format: MockupFormat = sp.format === "SQUARE_1_1" || sp.format === "PORTRAIT_2_3" ? sp.format : "LANDSCAPE_4_3";
  const style = promptProduct ? detectStyleProfile(promptProduct) : null;
  const roomPrompt = promptProduct && scene && style ? generateRoomPrompt({ productId: promptProduct.id, productType: promptProduct.productType, scene, style, format }) : null;

  return (
    <div className="max-w-7xl">
      <PageHeader
        title="Mockup stüdyosu"
        description="İki adım: (1) boş duvarlı bir oda görseli yükleyip duvarı işaretleyin, (2) ürün sayfasından deseni bu duvara yerleştirin. Desen olduğu gibi kullanılır; asla yeniden çizilmez veya renklendirilmez."
      />

      <div className="mb-6">
        <IntegrationStatus keys={["imageProvider"]}>
          Görsel üretim sağlayıcısı bağlı değil: sistem boş oda görselini kendisi üretmez. Aşağıdaki prompt&apos;la ürettiğiniz (veya kendi çektiğiniz) boş oda görselini
          şablon olarak yükleyin. Compositing (Aşama 2) sağlayıcı olmadan tamamen çalışır.
        </IntegrationStatus>
      </div>

      <div className="grid gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <CardHeader title="Ürünler" description="Mockup üretmek için ürün seçin. Onaylı mockup sayısı yalnızca görsel kontrolden geçenleri sayar." />
          {active.length === 0 ? (
            <EmptyState title="Ürün yok" action={<LinkButton href="/products/new">Ürün oluştur</LinkButton>} />
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
                <tr>
                  <th className="px-4 py-2">Ürün</th>
                  <th className="px-4 py-2">Tip</th>
                  <th className="px-4 py-2">Mockup</th>
                  <th className="px-4 py-2">Durum</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {active.map((p) => {
                  const mine = mockups.filter((m) => m.productId === p.id && m.status !== "ARCHIVED");
                  const approved = mine.filter((m) => m.status === "APPROVED").length;
                  return (
                    <tr key={p.id} data-mockup-product={p.sku}>
                      <td className="px-4 py-2">
                        <Link className="font-medium text-teal hover:underline" href={`/mockup-studio/${p.id}`}>
                          {p.name}
                        </Link>
                        <span className="block font-mono text-xs text-muted">{p.sku}</span>
                      </td>
                      <td className="px-4 py-2 text-xs">{PRODUCT_TYPE_LABELS[p.productType]}</td>
                      <td className="px-4 py-2 text-xs">
                        {mine.length} toplam · <span className={approved ? "text-[#2e6b3a]" : "text-muted"}>{approved} onaylı</span>
                      </td>
                      <td className="px-4 py-2">
                        <StatusBadge status={p.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader title="Aşama 1 · Boş oda prompt'u" description="Ürüne uygun sahne önerilir. Prompt deseni tarif etmez; yalnızca boş, maskelenebilir duvarlı oda ister." />
          <div className="space-y-3 p-5 text-sm">
            <form method="get" className="grid gap-3">
              <Field label="Ürün" htmlFor="rp-product">
                <Select id="rp-product" name="product" defaultValue={promptProduct?.id ?? ""}>
                  <option value="">— Ürün seçin —</option>
                  {active.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} · {p.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Sahne" htmlFor="rp-scene">
                  <Select id="rp-scene" name="scene" defaultValue={scene ?? ""}>
                    <option value="">Önerilen</option>
                    {SCENES.map((s) => (
                      <option key={s.key} value={s.key}>
                        {s.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Format" htmlFor="rp-format">
                  <Select id="rp-format" name="format" defaultValue={format}>
                    {Object.entries(MOCKUP_FORMATS).map(([k, f]) => (
                      <option key={k} value={k}>
                        {f.label}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <div>
                <Button type="submit" variant="secondary">
                  Prompt oluştur
                </Button>
              </div>
            </form>
            {promptProduct && (
              <div className="space-y-1 text-xs" data-testid="scene-suggestions">
                <p className="font-medium uppercase tracking-wide text-muted">Önerilen sahneler · stil: {style ? STYLE_PROFILES[style].label : "—"}</p>
                <ul className="space-y-0.5">
                  {suggestions.map((s) => (
                    <li key={s.scene}>
                      <Link className="text-teal hover:underline" href={`/mockup-studio?product=${promptProduct.id}&scene=${s.scene}&format=${format}`}>
                        {sceneLabel(s.scene)}
                      </Link>{" "}
                      <span className="text-muted">— {s.reason}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {roomPrompt && (
              <div className="space-y-2" data-testid="room-prompt">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted">Prompt (EN)</p>
                  <CopyButton text={roomPrompt.prompt} />
                </div>
                <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-md border border-line bg-ivory p-3 font-mono text-xs">{roomPrompt.prompt}</pre>
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted">Negative prompt</p>
                  <CopyButton text={roomPrompt.negativePrompt} />
                </div>
                <pre className="whitespace-pre-wrap rounded-md border border-line bg-ivory p-3 font-mono text-xs">{roomPrompt.negativePrompt}</pre>
                <ul className="list-disc pl-4 text-xs text-muted">
                  {roomPrompt.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader
          title="Oda şablonları"
          description="Her şablon: boş oda görseli + dört köşe duvar düzlemi + maskeler + duvar ölçüsü. Aynı odayı her üründe kullanmayın; kullanım sayısı aşağıda."
        />
        <div className="border-b border-line p-5">
          <ActionForm action={createTemplateAction} submitLabel="Oda görselini yükle ve duvarı tanımla" className="grid gap-3 md:grid-cols-3">
            <Field label="Boş oda görseli" htmlFor="room-file" hint="JPEG, PNG veya WEBP · en az 800×600 px. Duvarda desen olmamalı.">
              <Input id="room-file" name="file" type="file" accept="image/jpeg,image/png,image/webp" required />
            </Field>
            <Field label="Sahne" htmlFor="room-scene">
              <Select id="room-scene" name="scene" defaultValue={scene ?? "AMERICAN_LIVING_ROOM"}>
                {SCENES.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Kaynak" htmlFor="room-source">
              <Select id="room-source" name="roomSource" defaultValue="AI_GENERATED">
                {ROOM_SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {ROOM_SOURCE_LABELS[s]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Şablon adı" htmlFor="room-name">
              <Input id="room-name" name="name" placeholder="ör. Oak living room · window left" />
            </Field>
            <Field label="Duvar genişliği (in)" htmlFor="room-ww" hint="Bilinmiyorsa tahmin girin ve “tahmini” işaretli bırakın.">
              <Input id="room-ww" name="wallWidthIn" inputMode="decimal" placeholder="ör. 132" />
            </Field>
            <Field label="Duvar yüksekliği (in)" htmlFor="room-wh">
              <Input id="room-wh" name="wallHeightIn" inputMode="decimal" placeholder="ör. 96" />
            </Field>
            <label className="flex items-center gap-2 text-sm md:col-span-3">
              <input type="checkbox" name="wallDimsApproximate" defaultChecked /> Duvar ölçüsü tahmini
            </label>
            <Field label="Not" htmlFor="room-notes">
              <Textarea id="room-notes" name="notes" rows={1} />
            </Field>
          </ActionForm>
          <p className="mt-2 text-xs text-muted">Vercel üzerinde tek istekte ~4.5 MB sınırı vardır; büyük oda görsellerini yüklemeden önce JPEG olarak kaydedin.</p>
        </div>
        {templates.length === 0 ? (
          <EmptyState title="Henüz oda şablonu yok">Aşama 1 prompt&apos;uyla boş bir oda üretin veya kendi fotoğrafınızı yükleyin.</EmptyState>
        ) : (
          <ul className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
            {templates.map((t) => {
              const used = usage.get(t.id)?.size ?? 0;
              const ready = Boolean(t.wallQuad && t.wallWidthIn && t.wallHeightIn);
              return (
                <li key={t.id} className="overflow-hidden rounded-md border border-line" data-template={t.name ?? t.id}>
                  <Link href={`/mockup-studio/templates/${t.id}`} className="block">
                    {/* eslint-disable-next-line @next/next/no-img-element -- yetkili API rotasından oda görseli */}
                    <img src={`/api/mockup-templates/${t.id}/room`} alt={t.name ?? sceneLabel(t.scene)} className="aspect-[4/3] w-full object-cover" loading="lazy" />
                  </Link>
                  <div className="space-y-1 p-3 text-xs">
                    <p className="text-sm font-medium">{t.name ?? sceneLabel(t.scene)}</p>
                    <p className="text-muted">{sceneLabel(t.scene)}</p>
                    <div className="flex flex-wrap gap-1">
                      {ready ? <Badge tone="green">Duvar tanımlı</Badge> : <Badge tone="amber">Duvar tanımlanmadı</Badge>}
                      {t.roomImageIsAiGenerated && <Badge>AI oda</Badge>}
                      {t.wallDimsApproximate && <Badge tone="amber">Tahmini ölçü</Badge>}
                    </div>
                    <p className={used >= 5 ? "text-[#7a5300]" : "text-muted"}>
                      {used} üründe kullanıldı{used >= 5 ? " — farklı sahneler deneyin" : ""}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <div className="mt-6">
        <Notice tone="neutral" title="Bu fazda olmayanlar">
          Otomatik duvar algılama ve AI ile boş oda üretimi (sağlayıcı yok) henüz yok; duvar köşeleri ve maskeler elle çizilir. Arka plan kuyruğu yok: render istekle birlikte
          çalışır (~2–5 sn).
        </Notice>
      </div>
    </div>
  );
}
