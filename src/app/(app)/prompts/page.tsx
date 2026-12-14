import { redirect } from "next/navigation";
import { resetAiPromptAction, saveAiPromptAction, saveFigurePlaybookVersionAction, saveWallpaperPlaybookVersionAction } from "@/app/actions/ai-prompts";
import { LATEST_WALLPAPER_PLAYBOOK, WALLPAPER_PLAYBOOK_VERSION_IDS, WALLPAPER_PLAYBOOK_VERSIONS, wallpaperPlaybook } from "@/lib/domain/wallpaper-playbook";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Button, Card, CardHeader, Field, Notice, PageHeader, Select, Textarea } from "@/components/ui";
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
import { FIGURE_PLAYBOOK_VERSION_IDS, FIGURE_PLAYBOOK_VERSIONS, LATEST_FIGURE_PLAYBOOK, playbookForShop, playbookVersion } from "@/lib/domain/figure-playbook";
import { figureSettingsOf } from "@/lib/domain/figures";
import { CopyButton } from "@/components/design/copy-button";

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
      const brand = await repo.getBrandSettings();
      const version = shop.businessType === "FIGURE_3D" ? (figureSettingsOf(brand).playbookVersion ?? null) : null;
      const wallpaperVersion = shop.businessType === "WALLPAPER_POD" ? (brand.wallpaperPlaybookVersion ?? null) : null;
      return { shop, stored: eff.stored, source: eff.source, current: eff.instructions, version, wallpaperVersion };
    }),
  );
  const editable = rows.filter((r) => r !== null);
  const platformAdmin = await isPlatformAdmin();
  if (editable.length === 0) redirect("/erisim-yok");
  // Duvar kâğıdı önce, sonra 3D.
  editable.sort((a, b) => a.shop.businessType.localeCompare(b.shop.businessType) * -1);
  const figureRows = editable.filter((r) => r.shop.businessType === "FIGURE_3D");
  const wallpaperRows = editable.filter((r) => r.shop.businessType === "WALLPAPER_POD");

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
        {editable.map(({ shop, stored, source, current, wallpaperVersion }) => {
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
                  <pre className="mt-2 whitespace-pre-wrap rounded-md bg-ivory p-3 font-mono text-xs">{defaultInstructions(shop.businessType, "LISTING", wallpaperVersion)}</pre>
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

      {wallpaperRows.map(({ shop, wallpaperVersion }) => {
        const def = wallpaperPlaybook(wallpaperVersion);
        const example = def.commands.find((c) => c.referenceOnly);
        return (
          <Card key={`wp-playbook-${shop.id}`} data-testid="wallpaper-playbook">
            <CardHeader
              title={`Duvar kâğıdı kural seti · ${shop.name}`}
              description={
                def.systemMessage
                  ? `${def.version}: ana talimat ve ${def.commands.length} prompt (${def.commands.filter((c) => !c.referenceOnly).length} komut + eğitim örneği). İlanlar → ürün sayfasında seçilip ürünün verisiyle kopyalanır. Yalnız metin hazırlar; Etsy'ye yükleme ve yayın sizde.`
                  : `${def.version}: önceki düzen. Yalnız “AI ile oluştur” talimatı kullanılır, prompt paneli kapalı.`
              }
              action={<Badge tone={wallpaperVersion ? "gold" : "teal"}>{wallpaperVersion ? "Önceki sürüm seçili" : "En güncel sürüm"}</Badge>}
            />
            <div className="space-y-3 p-5 text-sm">
              <ActionForm
                key={`${shop.id}:${def.version}`}
                action={saveWallpaperPlaybookVersionAction.bind(null, shop.id)}
                submitLabel="Sürümü uygula"
                resetOnSuccess={false}
                className="flex flex-wrap items-end gap-3"
              >
                <Field label="Kural seti sürümü" htmlFor={`wp-playbook-${shop.id}`} hint="Önceki düzene dönmek için “vf-legacy” seçin; AI talimatı da eski varsayılana döner.">
                  <Select id={`wp-playbook-${shop.id}`} name="wallpaperPlaybookVersion" defaultValue={def.version}>
                    {WALLPAPER_PLAYBOOK_VERSION_IDS.map((v) => (
                      <option key={v} value={v}>
                        {v} · {WALLPAPER_PLAYBOOK_VERSIONS[v].label}
                        {v === LATEST_WALLPAPER_PLAYBOOK ? " (en güncel)" : ""}
                      </option>
                    ))}
                  </Select>
                </Field>
              </ActionForm>
              {def.intro && <p className="rounded-md bg-ivory p-3 text-xs">{def.intro}</p>}
              {def.systemMessage && (
                <details>
                  <summary className="cursor-pointer text-teal">Ana talimat</summary>
                  <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap rounded-md bg-ivory p-3 font-mono text-xs">{def.systemMessage}</pre>
                </details>
              )}
              {def.commands.length > 0 && (
                <details>
                  <summary className="cursor-pointer text-teal">{def.commands.length} prompt</summary>
                  <ol className="mt-2 space-y-2 text-xs">
                    {def.commands.map((c) => (
                      <li key={c.id}>
                        <b>
                          {c.no} / {c.label}
                        </b>{" "}
                        <span className="text-muted">
                          ({c.id}
                          {c.referenceOnly ? " · yalnız eğitim örneği" : ""}
                          {c.placeholders.length ? ` · yer tutucular: ${c.placeholders.join(", ")}` : ""})
                        </span>
                        <p className="whitespace-pre-wrap">{c.text}</p>
                      </li>
                    ))}
                  </ol>
                </details>
              )}
              {example && (
                <details>
                  <summary className="cursor-pointer text-teal">
                    Eğitim örneği: {example.no} / {example.label} (komut olarak gönderilmez)
                  </summary>
                  <pre className="mt-2 whitespace-pre-wrap rounded-md bg-ivory p-3 font-mono text-xs">{example.text}</pre>
                </details>
              )}
            </div>
          </Card>
        );
      })}

      {figureRows.map(({ shop, version }) => {
        const pb = playbookForShop(shop.name, version);
        const def = playbookVersion(pb.version);
        return (
          <Card key={`playbook-${shop.id}`} data-testid="figure-playbook">
            <CardHeader
              title={`3D figür kural seti · ${shop.name}`}
              description={`${pb.profile} · ${def.version} (${def.basis}). Claude'a giden sistem mesajı ve ${def.commands.length} komut. Ürün sayfasındaki İlan sekmesinden komut seçilip ürünün verisiyle kopyalanır. Yalnız taslak üretir; yayın kapalı.`}
              action={<Badge tone={version ? "gold" : "teal"}>{version ? "Önceki sürüm seçili" : "En güncel sürüm"}</Badge>}
            />
            <div className="space-y-3 p-5 text-sm">
              <ActionForm
                key={`${shop.id}:${def.version}`}
                action={saveFigurePlaybookVersionAction.bind(null, shop.id)}
                submitLabel="Sürümü uygula"
                resetOnSuccess={false}
                className="flex flex-wrap items-end gap-3"
              >
                <Field label="Kural seti sürümü" htmlFor={`playbook-${shop.id}`} hint="Önceki sürüme dönmek için seçip uygulayın; hiçbir sürüm silinmez.">
                  <Select id={`playbook-${shop.id}`} name="playbookVersion" defaultValue={def.version}>
                    {FIGURE_PLAYBOOK_VERSION_IDS.map((v) => (
                      <option key={v} value={v}>
                        {v} · {FIGURE_PLAYBOOK_VERSIONS[v].basis}
                        {v === LATEST_FIGURE_PLAYBOOK ? " (en güncel)" : ""}
                      </option>
                    ))}
                  </Select>
                </Field>
              </ActionForm>
              <ul className="grid gap-1 text-xs md:grid-cols-2">
                <li>Üretim {pb.productionDays.join("–")} iş günü · tahmini kargo {pb.shippingEstimateDays.join("–")} iş günü</li>
                <li>Gerçek yükseklik ≤ {pb.resinMaxHeightCm} cm Resin, üstü PLA; bilinmiyorsa boş</li>
                <li>Başlık en çok {pb.title.maxChars} karakter (hedef {pb.title.targetChars.join("–")}), 2 aday, biri seçili</li>
                <li>Tam {pb.tags.count} benzersiz etiket, her biri en çok {pb.tags.maxChars} karakter</li>
                <li>Alt metin hedef 70–130, en çok {pb.altMaxChars} karakter</li>
                {pb.personalizationMaxChars && <li>Kişiselleştirme talimatı en çok {pb.personalizationMaxChars} karakter</li>}
                <li>Varyasyon: {pb.variations.standard.join(" × ")} (çoklu sürümde {pb.variations.editions.join(" × ")})</li>
                {pb.sections.length > 0 && <li>{pb.sections.length} mağaza bölümü (kimlikleriyle)</li>}
                {pb.excludeFromRelisting.length > 0 && <li>Yeniden listelenmeyecek: {pb.excludeFromRelisting.join(", ")}</li>}
              </ul>
              {def.quickStart && <p className="rounded-md bg-ivory p-3 text-xs">{def.quickStart}</p>}
              <details>
                <summary className="cursor-pointer text-teal">Sistem mesajı</summary>
                <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap rounded-md bg-ivory p-3 font-mono text-xs">{def.systemMessage}</pre>
              </details>
              <details>
                <summary className="cursor-pointer text-teal">{def.commands.length} komut</summary>
                <ol className="mt-2 space-y-2 text-xs">
                  {def.commands.map((c) => (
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
              {def.personalizationTexts.length > 0 && (
                <details>
                  <summary className="cursor-pointer text-teal">Kişiselleştirme talimatları (alıcıya, İngilizce)</summary>
                  <ul className="mt-2 space-y-2 text-xs">
                    {def.personalizationTexts.map((t) => (
                      <li key={t.label} className="flex items-start justify-between gap-3">
                        <span>
                          <b>{t.label}</b> <span className="text-muted">({[...t.text].length} karakter)</span>
                          <br />
                          {t.text}
                        </span>
                        <CopyButton text={t.text} />
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {def.example && (
                <details>
                  <summary className="cursor-pointer text-teal">Örnek ilan: Orin (referans, sisteme komut olarak gitmez)</summary>
                  <div className="mt-2 space-y-2 text-xs">
                    <p className="text-muted">{def.example.note_tr}</p>
                    <p>
                      <b>Ana başlık:</b> {def.example.primary_title}
                    </p>
                    <p>
                      <b>Alternatif:</b> {def.example.alternative_title}
                    </p>
                    <pre className="whitespace-pre-wrap rounded-md bg-ivory p-3 font-sans">{def.example.description}</pre>
                    <p>
                      <b>Etiketler:</b> {def.example.tags.join(", ")}
                    </p>
                    <ol className="list-decimal pl-5">
                      {def.example.alt_texts.map((t) => (
                        <li key={t}>{t}</li>
                      ))}
                    </ol>
                  </div>
                </details>
              )}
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
