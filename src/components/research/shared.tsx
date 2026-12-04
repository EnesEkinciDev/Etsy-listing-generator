import Link from "next/link";
import { Badge, Field, Input, Select } from "@/components/ui";
import { DATA_SOURCE_KIND_LABELS, type DataSource } from "@/lib/domain/research";
import { requireIntegration } from "@/lib/integrations";
import { getDefinition, type IntegrationKey } from "@/lib/integrations/catalog";

export const fmtDate = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString("tr-TR", { timeZone: "UTC" }) : "—");
export const fmtNum = (n: number | null | undefined, digits = 2) =>
  n === null || n === undefined ? "Veri yok" : n.toLocaleString("en-US", { maximumFractionDigits: digits });
export const usd = (n: number | null | undefined) => (n === null || n === undefined ? "—" : n.toLocaleString("en-US", { style: "currency", currency: "USD" }));
export const pct = (c: number | null | undefined) => (c === null || c === undefined ? "—" : `%${Math.round(c * 100)}`);

export function EstimateBadge({ isEstimate }: { isEstimate: boolean }) {
  return isEstimate ? <Badge tone="amber">Tahmin</Badge> : <Badge tone="green">Gerçek / gözlem</Badge>;
}

export function DataSourceSelect({ sources, name = "dataSourceId", id = name }: { sources: DataSource[]; name?: string; id?: string }) {
  return (
    <Field label="Veri kaynağı" htmlFor={id} hint={sources.length === 0 ? "Önce Genel bakış sekmesinden kaynak ekleyin (isteğe bağlı)." : undefined}>
      <Select id={id} name={name} defaultValue="">
        <option value="">— Belirtilmedi —</option>
        {sources.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name} ({DATA_SOURCE_KIND_LABELS[s.kind]})
          </option>
        ))}
      </Select>
    </Field>
  );
}

export function CsvFields({ template, sources }: { template: string; sources?: DataSource[] }) {
  return (
    <>
      {sources && <DataSourceSelect sources={sources} id={`csv-ds-${template}`} />}
      <Field
        label="CSV dosyası"
        htmlFor={`csv-${template}`}
        hint={
          <>
            Başlıklar şablondaki gibi olmalı.{" "}
            <a className="text-teal underline" href={`/api/csv-templates/${template}`}>
              Boş şablonu indir
            </a>
            . Hatalı satır varsa hiçbir satır içe aktarılmaz.
          </>
        }
      >
        <Input id={`csv-${template}`} name="file" type="file" accept=".csv,text/csv" required />
      </Field>
    </>
  );
}

export function EstimateSelect({ name = "isEstimate", id = name }: { name?: string; id?: string }) {
  return (
    <Field label="Gerçek mi tahmin mi?" htmlFor={id}>
      <Select id={id} name={name} required defaultValue="">
        <option value="" disabled>
          Seçin
        </option>
        <option value="false">Gerçek / doğrudan gözlem</option>
        <option value="true">Tahmin (sağlayıcı modeli)</option>
      </Select>
    </Field>
  );
}

/** Anahtar gerektiren yetenekler için durum satırı (anahtar yoksa hata değil bilgi). */
export async function IntegrationStatus({ keys, children }: { keys: IntegrationKey[]; children?: React.ReactNode }) {
  const checks = await Promise.all(keys.map(async (k) => ({ key: k, name: getDefinition(k).name, ok: (await requireIntegration(k)).ok })));
  return (
    <div className="rounded-md border border-line bg-ivory px-4 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {checks.map((c) => (
          <span key={c.key} className="flex items-center gap-1.5">
            {c.name} {c.ok ? <Badge tone="teal">Kaydedildi (test edilmedi)</Badge> : <Badge>Anahtar girilmedi</Badge>}
          </span>
        ))}
      </div>
      {children && <div className="mt-1.5 text-xs text-muted">{children}</div>}
      {checks.some((c) => !c.ok) && (
        <p className="mt-1.5 text-xs text-muted">
          Anahtarlar{" "}
          <Link className="text-teal underline" href="/settings/integrations">
            Ayarlar → Entegrasyonlar
          </Link>{" "}
          ekranından girilir.
        </p>
      )}
    </div>
  );
}
