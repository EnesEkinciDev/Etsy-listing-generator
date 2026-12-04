import { IntegrationForm } from "@/components/integrations/integration-form";
import { SettingsNav } from "@/components/settings-nav";
import { Badge, Card, CardHeader, Notice, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { backendMode, supabaseStatus } from "@/lib/config/env";
import { getIntegrationStatuses, getSecretContext } from "@/lib/integrations";

export const metadata = { title: "Entegrasyonlar" };

export default async function IntegrationsPage() {
  await requireUser();
  const [rows, ctx] = await Promise.all([getIntegrationStatuses(), getSecretContext()]);
  const sb = supabaseStatus();
  return (
    <div className="max-w-5xl">
      <PageHeader title="Ayarlar" />
      <SettingsNav active="/settings/integrations" />
      <Notice tone="teal" title="Anahtarlar yalnızca sunucuda, şifreli saklanır">
        Buradan girilen değerler sunucuda AES-256-GCM ile şifrelenir ve tarayıcıya geri gönderilmez; ekranda yalnızca son 4 karakter görünür.
        Boş bırakılan alanlar değiştirilmez. Panelden girilen değer, aynı adlı ortam değişkeninin önüne geçer. “Kaydedildi” canlı erişimin doğrulandığı
        anlamına gelmez; bağlantı testleri ilgili fazlarda eklenecek. Anahtar girilmeyen özellikler hata vermez, “anahtar girilmedi” durumunda bekler.
      </Notice>
      <div className="mt-4">
        <Notice tone="neutral" title={`Etkin mağaza: ${ctx.shopName}`}>
          “Bu mağazaya özel” alanlar (ör. Etsy mağaza ID) yalnızca bu mağazada geçerlidir. “Tüm mağazalarda ortak” alanlar (Claude, Etsy keystring ve shared
          secret gibi) bir kez girilir ve bütün mağazalarda kullanılır; “{ctx.accountShopName}” altında saklanır. Tek bir Etsy geliştirici uygulaması
          birden çok mağazaya bağlanabilir: her mağaza için yalnızca mağaza ID&apos;sini girin.
        </Notice>
      </div>
      {(ctx.disabledReason || ctx.accountDisabledReason) && (
        <div className="mt-4">
          <Notice tone="amber" title="Panelden kaydetme kısıtlı">
            {[ctx.disabledReason, ctx.accountDisabledReason !== ctx.disabledReason ? ctx.accountDisabledReason : null].filter(Boolean).join(" ")}
          </Notice>
        </div>
      )}

      <div className="mt-6 grid gap-5">
        {rows.map((r) => (
          <Card key={r.key} data-integration={r.key}>
            <CardHeader
              title={r.name}
              description={`${r.purpose} · Faz ${r.phase}`}
              action={
                r.configured ? (
                  <Badge tone="teal">Kaydedildi (test edilmedi)</Badge>
                ) : r.missing.length < r.fields.length ? (
                  <Badge tone="amber">Eksik alan var</Badge>
                ) : (
                  <Badge>Anahtar girilmedi</Badge>
                )
              }
            />
            {r.note && <p className="px-5 pt-3 text-xs text-muted">{r.note}</p>}
            <IntegrationForm integration={r.key} integrationName={r.name} fields={r.fields} disabled={Boolean(ctx.disabledReason && ctx.accountDisabledReason)} />
          </Card>
        ))}

        <Card>
          <CardHeader
            title="Supabase (DB, Auth, Storage)"
            description="Uygulamanın açılabilmesi için gerekli altyapı; yalnızca sunucu ortam değişkenleriyle ayarlanır."
            action={sb.configured ? <Badge tone="teal">Yapılandırıldı (test edilmedi)</Badge> : <Badge>Yerel mod</Badge>}
          />
          <div className="px-5 py-4 text-sm text-muted">
            {backendMode() === "local"
              ? "Supabase yapılandırılmadığı için uygulama yerel JSON modunda çalışıyor."
              : `Service role anahtarı: ${sb.serviceRole ? "tanımlı" : "tanımsız"}.`}
            {sb.missing.length > 0 && <span className="mt-1 block font-mono text-xs">Eksik: {sb.missing.join(", ")}</span>}
          </div>
        </Card>
      </div>
    </div>
  );
}
