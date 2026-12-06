import Link from "next/link";
import { resetAiPromptAction, saveAiPromptAction } from "@/app/actions/ai-prompts";
import { switchShopAction } from "@/app/actions/shops";
import { AdminTabs } from "@/components/admin/admin-tabs";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Button, Card, CardHeader, Field, Notice, PageHeader, Textarea } from "@/components/ui";
import { requireAdmin } from "@/lib/auth/access";
import { getRepository } from "@/lib/data";
import { getActiveShop, listShops } from "@/lib/data/shops";
import { composeSystemPrompt, defaultInstructions, PROMPT_MAX_LENGTH, resolveInstructions } from "@/lib/domain/ai-prompts";
import { figureLockedRules } from "@/lib/domain/figure-listing-ai";
import { wallpaperLockedRules } from "@/lib/domain/listing-ai";
import { RESTRICTED_CLAIMS } from "@/lib/domain/readiness";
import { BUSINESS_TYPE_LABELS } from "@/lib/domain/shops";
import { getStoredPrompt } from "@/lib/services/ai-prompts";

export const metadata = { title: "AI promptları" };

export default async function AdminPromptsPage() {
  await requireAdmin();
  const [shop, shops, repo] = await Promise.all([getActiveShop(), listShops(), getRepository()]);
  const stored = await getStoredPrompt(repo, "LISTING");
  const current = resolveInstructions(stored, shop.businessType);
  const figure = shop.businessType === "FIGURE_3D";
  // Kilitli kurallar örnek bir ürün için gösterilir (gerçek üretimde ürüne göre doldurulur).
  const locked = figure ? figureLockedRules("<seri adı>", false) : wallpaperLockedRules(false, Object.keys(RESTRICTED_CLAIMS));
  const preview = composeSystemPrompt(current, locked);
  const others = shops.filter((s) => s.id !== shop.id);

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title="Yönetim"
        description={`AI ilan promptları — ${shop.name} (${BUSINESS_TYPE_LABELS[shop.businessType]}). Her mağazanın talimatı ayrıdır.`}
      />
      <AdminTabs active="prompts" />

      <Card>
        <CardHeader title="Mağaza" description="Talimatlar etkin mağazaya kaydedilir. Diğer mağazanın talimatını düzenlemek için ona geçin." />
        <div className="flex flex-wrap items-center gap-3 p-5 text-sm">
          <Badge tone="teal">{shop.name}</Badge>
          {others.map((s) => (
            <form key={s.id} action={switchShopAction}>
              <input type="hidden" name="shopId" value={s.id} />
              <input type="hidden" name="returnTo" value="/admin/prompts" />
              <Button variant="secondary" className="text-xs">
                {s.name} promptlarına geç
              </Button>
            </form>
          ))}
        </div>
      </Card>

      <Card data-testid="prompt-editor">
        <CardHeader
          title={figure ? "3D figür ilanı talimatı" : "Duvar kâğıdı ilanı talimatı"}
          description={
            stored
              ? `Özelleştirilmiş · son düzenleyen ${stored.updatedBy ?? "—"}, ${new Date(stored.updatedAt).toLocaleString("tr-TR")}`
              : "Varsayılan talimat kullanılıyor."
          }
          action={stored ? <Badge tone="gold">Özel</Badge> : <Badge>Varsayılan</Badge>}
        />
        <div className="space-y-4 p-5">
          <p className="text-sm text-muted">
            “AI ile oluştur” bu talimatla başlığı, 13 etiketi ve açıklamanın giriş paragrafını yazar ({figure ? "ürün sayfası → İlan sekmesi" : "İlanlar sayfası"}). Ses
            tonunu, üslubu, başlık sırasını ve etiket tercihlerini buradan yönetin. Talimatı İngilizce yazmanız önerilir; müşteri metni her zaman ABD İngilizcesi
            üretilir.
          </p>
          <ActionForm key={`${shop.id}:${stored?.updatedAt ?? "default"}`} action={saveAiPromptAction} submitLabel="Talimatı kaydet" resetOnSuccess={false} className="grid gap-3">
            <input type="hidden" name="promptKey" value="LISTING" />
            <Field label="Talimat" htmlFor="instructions" hint={`En fazla ${PROMPT_MAX_LENGTH} karakter.`}>
              <Textarea id="instructions" name="instructions" rows={14} required maxLength={PROMPT_MAX_LENGTH} defaultValue={current} className="font-mono text-xs" />
            </Field>
          </ActionForm>
          {stored && (
            <form action={resetAiPromptAction}>
              <input type="hidden" name="promptKey" value="LISTING" />
              <Button variant="ghost" className="px-0 text-xs text-burgundy">
                Varsayılana dön
              </Button>
            </form>
          )}
          <details className="text-sm">
            <summary className="cursor-pointer text-teal">Varsayılan talimatı göster</summary>
            <pre className="mt-2 whitespace-pre-wrap rounded-md bg-ivory p-3 font-mono text-xs">{defaultInstructions(shop.businessType)}</pre>
          </details>
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Kilitli kurallar (değiştirilemez)"
          description="Talimatınızın sonuna her zaman eklenir ve onu geçersiz kılar. Model çıktısı ayrıca kodda yeniden doğrulanır."
        />
        <ul className="list-disc space-y-1 py-4 pl-10 pr-5 text-sm">
          {locked.filter(Boolean).map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <p className="border-t border-line px-5 py-3 text-xs text-muted">
          {figure
            ? "Seri/marka adı yalnızca figür bilgisinde “lisanslı” işaretliyse kullanılabilir; aksi hâlde başlık, etiket ve girişten çıkarılır."
            : "Mural/seamless kuralı ve yasaklı iddialar ürüne göre doldurulur: belgeli (doğrulanmış) iddialar yasak listesinden çıkar."}
        </p>
      </Card>

      <Card>
        <CardHeader title="AI'ye giden sistem mesajının önizlemesi" description="Örnek ürün için; ürün bilgileri ayrı bir mesajla JSON olarak gönderilir." />
        <pre className="max-h-96 overflow-auto whitespace-pre-wrap p-5 font-mono text-xs">{preview}</pre>
      </Card>

      <Notice tone="teal" title="Sağlayıcılar">
        Hangi AI sağlayıcılarının hangi sırayla deneneceği{" "}
        <Link href="/settings/integrations" className="text-teal underline">
          Ayarlar → Entegrasyonlar
        </Link>
        &apos;dan yönetilir. Sağlayıcılara yalnızca ürün bilgisi gönderilir; müşteri veya sipariş verisi gönderilmez.
      </Notice>
    </div>
  );
}
