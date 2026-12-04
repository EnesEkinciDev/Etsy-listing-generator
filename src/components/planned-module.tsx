import Link from "next/link";
import { Badge, Card, CardHeader, LinkButton, PageHeader } from "@/components/ui";
import { requireIntegration } from "@/lib/integrations";
import { getDefinition, type IntegrationKey } from "@/lib/integrations/catalog";

/**
 * Henüz geliştirilmemiş modül sayfası. İşlevsiz buton GÖSTERMEZ; yalnızca
 * kapsamı, fazı ve şu an kullanılabilecek gerçek alternatifleri listeler.
 */
export async function PlannedModule({
  title,
  phase,
  summary,
  scope,
  availableNow,
  requires = [],
}: {
  title: string;
  phase: number;
  summary: string;
  scope: string[];
  availableNow?: { href: string; label: string }[];
  /** Modülün ihtiyaç duyacağı entegrasyonlar; anahtar yoksa hata değil durum gösterilir. */
  requires?: IntegrationKey[];
}) {
  const checks = await Promise.all(requires.map(async (k) => ({ key: k, name: getDefinition(k).name, check: await requireIntegration(k) })));
  return (
    <div className="max-w-4xl">
      <PageHeader title={title} description={summary} />
      <Card>
        <CardHeader title={`Faz ${phase} kapsamında geliştirilecek`} description="Bu modül henüz çalışmıyor; sahte veri veya işlevsiz buton gösterilmez." />
        <ul className="list-disc space-y-1 px-10 py-5 text-sm">
          {scope.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
        {checks.length > 0 && (
          <div className="border-t border-line px-5 py-4 text-sm">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">Gerekli entegrasyonlar</p>
            <ul className="space-y-1.5">
              {checks.map((c) => (
                <li key={c.key} className="flex flex-wrap items-center gap-2">
                  <span>{c.name}</span>
                  {c.check.ok ? <Badge tone="teal">Kaydedildi (test edilmedi)</Badge> : <Badge>Anahtar girilmedi</Badge>}
                </li>
              ))}
            </ul>
            {checks.some((c) => !c.check.ok) && (
              <p className="mt-2 text-xs text-muted">
                Eksik anahtarları{" "}
                <Link className="text-teal underline" href="/settings/integrations">
                  Ayarlar → Entegrasyonlar
                </Link>{" "}
                ekranından girebilirsiniz.
              </p>
            )}
          </div>
        )}
        {availableNow && availableNow.length > 0 && (
          <div className="flex flex-wrap gap-2 border-t border-line px-5 py-4">
            <span className="self-center text-xs text-muted">Şu an kullanılabilir:</span>
            {availableNow.map((a) => (
              <LinkButton key={a.href} variant="secondary" href={a.href}>
                {a.label}
              </LinkButton>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
