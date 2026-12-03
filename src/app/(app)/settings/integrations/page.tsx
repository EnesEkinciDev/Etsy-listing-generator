import { SettingsNav } from "@/components/settings-nav";
import { Badge, Card, Notice, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { integrationStatuses } from "@/lib/config/env";

export const metadata = { title: "Entegrasyonlar" };

export default async function IntegrationsPage() {
  await requireUser();
  const rows = integrationStatuses();
  return (
    <div className="max-w-5xl">
      <PageHeader title="Ayarlar" />
      <SettingsNav active="/settings/integrations" />
      <Notice tone="teal" title="Anahtarlar yalnızca sunucuda">
        API anahtarları sunucu ortam değişkenlerinde tutulur ve bu ekrana gönderilmez; yalnızca eksik değişkenlerin adları gösterilir. “Yapılandırıldı”
        canlı erişimin doğrulandığı anlamına gelmez; bağlantı testleri ilgili fazlarda eklenecek.
      </Notice>
      <Card className="mt-6">
        <table className="w-full text-sm">
          <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
            <tr>
              <th className="px-4 py-2">Servis</th>
              <th className="px-4 py-2">Amaç</th>
              <th className="px-4 py-2">Faz</th>
              <th className="px-4 py-2">Durum</th>
              <th className="px-4 py-2">Eksik değişkenler</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.key}>
                <td className="px-4 py-2.5 font-medium">{r.name}</td>
                <td className="px-4 py-2.5 text-muted">
                  {r.purpose}
                  {r.note && <span className="block text-xs">{r.note}</span>}
                </td>
                <td className="px-4 py-2.5">{r.phase}</td>
                <td className="px-4 py-2.5">{r.configured ? <Badge tone="teal">Yapılandırıldı (test edilmedi)</Badge> : <Badge>Bağlı değil</Badge>}</td>
                <td className="px-4 py-2.5 font-mono text-xs">{r.missing.join(", ") || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
