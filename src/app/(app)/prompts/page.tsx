import { redirect } from "next/navigation";
import { resetAiPromptAction, saveAiPromptAction } from "@/app/actions/ai-prompts";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Button, Card, CardHeader, Field, Notice, PageHeader, Textarea } from "@/components/ui";
import { getMemberAccessForShop } from "@/lib/auth/access";
import { getRepositoryForShop } from "@/lib/data";
import { getActiveShop, listShops } from "@/lib/data/shops";
import { hasPermission } from "@/lib/domain/access";
import { composeSystemPrompt, defaultInstructions, PROMPT_MAX_LENGTH } from "@/lib/domain/ai-prompts";
import { figureLockedRules } from "@/lib/domain/figure-listing-ai";
import { wallpaperLockedRules } from "@/lib/domain/listing-ai";
import { RESTRICTED_CLAIMS } from "@/lib/domain/readiness";
import type { Shop } from "@/lib/domain/shops";
import { getEffectivePrompt } from "@/lib/services/ai-prompts";
import { setPlatformPromptFromShopAction } from "@/app/actions/platform";
import { SETTING_SOURCE_LABELS } from "@/lib/domain/platform-defaults";
import { isPlatformAdmin } from "@/lib/services/applications";
import Link from "next/link";
import { FIGURE_COMMANDS, FIGURE_PLAYBOOK_BASIS, FIGURE_SYSTEM_MESSAGE_TR, playbookForShop } from "@/lib/domain/figure-playbook";

export const metadata = { title: "AI promptları" };

const SECTION: Record<Shop["businessType"], { title: string; where: string }> = {
  WALLPAPER_POD: { title: "Duvar kâğıdı (Wallpaper) ilan promptu", where: "İlanlar → ürün → “AI ile oluştur”" },
  FIGURE_3D: { title: "3D figür ilan promptu", where: "Ürünler → ürün → İlan sekmesi → “AI ile oluştur”" },
};

/**
 * Tüm mağazaların AI ilan talimatları tek sayfada, mağaza değiştirmeden.
 * Her bölüm yalnızca o mağazada “Prompt yönetimi” yetkisi olana (veya sahibe) açıktır.
 */
export default async function PromptsPage() {
  // Kendi mağazaları + (platform yöneticisi müşteri mağazasındaysa) açık olan müşteri mağazası.
  const active = await getActiveShop();
  const shops = (await listShops()).filter((s) => s.own !== false || s.id === active.id);
  const rows = await Promise.all(
    shops.map(async (shop) => {
      const access = await getMemberAccessForShop(shop.id);
      if (!hasPermission(access, "prompt-management")) return null;
      const repo = await getRepositoryForShop(shop.id);
      if (!repo) return null;
      const eff = await getEffectivePrompt(repo, shop.businessType);
      return { shop, stored: eff.stored, source: eff.source, current: eff.instructions };
    }),
  );
  const editable = rows.filter((r) => r !== null);
  const platformAdmin = await isPlatformAdmin();
  if (editable.length === 0) redirect("/erisim-yok");
  // Duvar kâğıdı önce, sonra 3D.
  editable.sort((a, b) => a.shop.businessType.localeCompare(b.shop.businessType) * -1);

  return (
    <div className="max-w-7xl space-y-6">
      <PageHeader
        title="AI promptları"
        description="“AI ile oluştur” düğmesinin ilan yazarken izlediği talimatlar. Her mağazanın kendi talimatı var; burada hepsini birlikte düzenlersiniz."
      />
      <Notice tone="teal" title="Nasıl çalışır?">
        AI; başlığı, 13 etiketi ve açıklamanın ilk paragrafını yazar. Aşağıdaki kutuya ses tonunu, üslubu ve başlık/etiket tercihlerini yazın (İngilizce önerilir;
        müşteri metni her zaman ABD İngilizcesi üretilir). Etsy sınırları ve yasaklı iddialar gibi <b>kilitli kurallar</b> her zaman otomatik eklenir; kutudaki metin
        onları geçersiz kılamaz. Bu sayfayı mağaza sahibi ve Yönetim → Ekip ve yetkiler&apos;de <b>“Prompt yönetimi”</b> verilen kişiler görür.
      </Notice>

      <div className={editable.length > 1 ? "grid gap-6 xl:grid-cols-2" : "grid gap-6"}>
        {editable.map(({ shop, stored, source, current }) => {
          const figure = shop.businessType === "FIGURE_3D";
          const locked = figure ? figureLockedRules("<seri adı>", false) : wallpaperLockedRules(false, Object.keys(RESTRICTED_CLAIMS));
          const s = SECTION[shop.businessType];
          return (
            <Card key={shop.id} data-testid={`prompt-${shop.businessType}`}>
              <CardHeader
                title={s.title}
                description={
                  <>
                    Mağaza: <b>{shop.name}</b> · Kullanıldığı yer: {s.where}
                    <br />
                    {stored
                      ? `Son düzenleyen ${stored.updatedBy ?? "—"}, ${new Date(stored.updatedAt).toLocaleString("tr-TR")}`
                      : source === "PLATFORM"
                        ? "Platformun ana talimatı kullanılıyor; platform yöneticisi güncelleyince burası da güncellenir."
                        : "Henüz değiştirilmedi: sistemin varsayılan talimatı kullanılıyor."}
                  </>
                }
                action={<Badge tone={source === "SHOP" ? "gold" : source === "PLATFORM" ? "teal" : "neutral"}>{SETTING_SOURCE_LABELS[source]}</Badge>}
              />
              <div className="space-y-4 p-5">
                <ActionForm
                  key={`${shop.id}:${stored ? "custom" : "default"}`}
                  action={saveAiPromptAction.bind(null, shop.id)}
                  submitLabel="Kaydet"
                  resetOnSuccess={false}
                  className="grid gap-3"
                >
                  <input type="hidden" name="promptKey" value="LISTING" />
                  <Field label="Talimat" htmlFor={`instructions-${shop.id}`} hint={`En fazla ${PROMPT_MAX_LENGTH} karakter.`}>
                    <Textarea
                      id={`instructions-${shop.id}`}
                      name="instructions"
                      rows={12}
                      required
                      maxLength={PROMPT_MAX_LENGTH}
                      defaultValue={current}
                      className="font-mono text-xs"
                    />
                  </Field>
                </ActionForm>
                <div className="flex flex-wrap gap-4">
                  {stored && (
                    <form action={resetAiPromptAction.bind(null, shop.id)}>
                      <input type="hidden" name="promptKey" value="LISTING" />
                      <Button variant="ghost" className="px-0 text-xs text-burgundy">
                        Mağazaya özel talimatı sil (platform/sistem varsayılanına dön)
                      </Button>
                    </form>
                  )}
                  {platformAdmin && source !== "PLATFORM" && (
                    <form action={setPlatformPromptFromShopAction.bind(null, shop.id)}>
                      <Button variant="ghost" className="px-0 text-xs text-teal" title="Kendi talimatı olmayan bütün mağazalar bu talimatı kullanır.">
                        Bu talimatı {figure ? "3D figür" : "duvar kâğıdı"} mağazaları için platform varsayılanı yap
                      </Button>
                    </form>
                  )}
                </div>
                <details className="text-sm">
                  <summary className="cursor-pointer text-teal">Kilitli kurallar (otomatik eklenir, değiştirilemez)</summary>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
                    {locked.filter(Boolean).map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs text-muted">
                    {figure
                      ? "Seri/marka adı yalnızca figür bilgisinde “lisanslı” işaretliyse kullanılabilir."
                      : "Mural/seamless kuralı ve yasaklı iddialar ürüne göre doldurulur: belgeli iddialar yasak listesinden çıkar."}
                  </p>
                </details>
                <details className="text-sm">
                  <summary className="cursor-pointer text-teal">Varsayılan talimatı göster</summary>
                  <pre className="mt-2 whitespace-pre-wrap rounded-md bg-ivory p-3 font-mono text-xs">{defaultInstructions(shop.businessType)}</pre>
                </details>
                <details className="text-sm">
                  <summary className="cursor-pointer text-teal">AI&apos;ye giden tam mesajın önizlemesi</summary>
                  <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-md bg-ivory p-3 font-mono text-xs">{composeSystemPrompt(current, locked)}</pre>
                </details>
              </div>
            </Card>
          );
        })}
      </div>

      {editable
        .filter((r) => r.shop.businessType === "FIGURE_3D")
        .map(({ shop }) => {
          const pb = playbookForShop(shop.name);
          return (
            <Card key={`playbook-${shop.id}`} data-testid="figure-playbook">
              <CardHeader
                title={`3D figür kural seti · ${shop.name}`}
                description={`${pb.profile} · ${pb.version} (${FIGURE_PLAYBOOK_BASIS}). Claude'a giden sistem mesajı ve 22 kısayol komutu. Ürün sayfasındaki İlan sekmesinden komut seçip ürünün verisiyle kopyalanır. Yalnız taslak üretir; yayın kapalı.`}
                action={<Badge tone="teal">Salt okunur</Badge>}
              />
              <div className="space-y-3 p-5 text-sm">
                <ul className="grid gap-1 text-xs md:grid-cols-2">
                  <li>Üretim {pb.productionDays.join("–")} iş günü · tahmini kargo {pb.shippingEstimateDays.join("–")} iş günü</li>
                  <li>Gerçek yükseklik ≤ {pb.resinMaxHeightCm} cm Resin, üstü PLA; bilinmiyorsa boş</li>
                  <li>Başlık en çok {pb.title.maxChars} karakter (hedef {pb.title.targetChars.join("–")}), 2 aday, biri seçili</li>
                  <li>Tam {pb.tags.count} benzersiz etiket, her biri en çok {pb.tags.maxChars} karakter</li>
                  <li>Varyasyon: {pb.variations.standard.join(" × ")} (çoklu sürümde {pb.variations.editions.join(" × ")})</li>
                  <li>
                    Anahtar kelime ağırlıkları:{" "}
                    {Object.entries(pb.weights)
                      .map(([k, v]) => `${k} ${v}`)
                      .join(", ")}
                  </li>
                  {pb.sections.length > 0 && <li>{pb.sections.length} mağaza bölümü (kimlikleriyle)</li>}
                  {pb.excludeFromRelisting.length > 0 && <li>Yeniden listelenmeyecek: {pb.excludeFromRelisting.join(", ")}</li>}
                </ul>
                <details>
                  <summary className="cursor-pointer text-teal">Sistem mesajı</summary>
                  <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap rounded-md bg-ivory p-3 font-mono text-xs">{FIGURE_SYSTEM_MESSAGE_TR}</pre>
                </details>
                <details>
                  <summary className="cursor-pointer text-teal">22 komut</summary>
                  <ol className="mt-2 space-y-2 text-xs">
                    {FIGURE_COMMANDS.map((c) => (
                      <li key={c.id}>
                        <b>
                          {c.no} / {c.label}
                        </b>{" "}
                        <span className="text-muted">
                          ({c.id} · girdiler: {c.inputs.join(", ")})
                        </span>
                        <p className="whitespace-pre-wrap">{c.text}</p>
                      </li>
                    ))}
                  </ol>
                </details>
                {pb.sections.length > 0 && (
                  <details>
                    <summary className="cursor-pointer text-teal">Mağaza bölümleri</summary>
                    <ul className="mt-2 grid gap-1 text-xs md:grid-cols-2">
                      {pb.sections.map((x) => (
                        <li key={x.id}>
                          {x.name} <span className="text-muted">({x.id})</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            </Card>
          );
        })}

      <p className="text-xs text-muted">
        Hangi AI sağlayıcısının hangi sırayla deneneceği{" "}
        <Link href="/settings/integrations" className="text-teal underline">
          Ayarlar → Entegrasyonlar
        </Link>
        &apos;dan yönetilir. Sağlayıcılara yalnızca ürün bilgisi gider; müşteri veya sipariş verisi gönderilmez.
      </p>
    </div>
  );
}
