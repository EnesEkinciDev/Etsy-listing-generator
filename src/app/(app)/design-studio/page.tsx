import Link from "next/link";
import { QcBadge, StatusBadge } from "@/components/badges";
import { IntegrationStatus } from "@/components/research/shared";
import { Badge, Card, EmptyState, LinkButton, PageHeader } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { DESIGN_STATUS_LABELS, type DesignVersion } from "@/lib/domain/research";
import { isWallpaperType } from "@/lib/domain/shops";
import { PRODUCT_TYPE_LABELS } from "@/lib/domain/types";

export const metadata = { title: "Tasarım stüdyosu" };

export default async function DesignStudioPage() {
  const repo = await getRepository();
  const [products, versions] = await Promise.all([repo.listProducts({}), repo.list("designVersions", { limit: 5000 })]);
  const current = new Map<string, DesignVersion>();
  for (const v of versions) current.set(`${v.productId}:${v.version}`, v);
  const active = products.filter((p) => p.status !== "ARCHIVED" && isWallpaperType(p.productType));

  return (
    <div className="max-w-7xl">
      <PageHeader
        title="Tasarım stüdyosu"
        description="Bir ürün seçin: önce tasarım brief'ini ve İngilizce promptu hazırlayın, sonra deseni yükleyin. Sistem baskıya uygunluğu (ek yeri, çözünürlük, oran, renk) kontrol eder ve desenin tekrarını önizler."
        action={
          <div className="flex gap-2">
            <LinkButton variant="secondary" href="/opportunities">
              Fırsattan başla
            </LinkButton>
            <LinkButton href="/products/new">Yeni ürün</LinkButton>
          </div>
        }
      />
      <div className="mb-6">
        <IntegrationStatus keys={["imageProvider", "anthropic"]}>
          Görsel üretim sağlayıcısı bağlı olmadığı için sistem görsel üretmez. Prompt&apos;u kopyalayıp kullandığınız araçta üretin ve sonucu ORIGINAL artwork olarak
          yükleyin; QC ve önizleme bu dosya üzerinde çalışır.
        </IntegrationStatus>
      </div>
      <Card>
        {active.length === 0 ? (
          <EmptyState title="Ürün yok" action={<LinkButton href="/products/new">Ürün oluştur</LinkButton>} />
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
              <tr>
                <th className="px-4 py-2">Ürün</th>
                <th className="px-4 py-2">Tip</th>
                <th className="px-4 py-2">Versiyon</th>
                <th className="px-4 py-2">Brief / prompt</th>
                <th className="px-4 py-2">Durum</th>
                <th className="px-4 py-2">Baskı QC</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {active.map((p) => {
                const v = current.get(`${p.id}:${p.designVersion}`);
                return (
                  <tr key={p.id} data-design-product={p.sku}>
                    <td className="px-4 py-2">
                      <Link className="font-medium text-teal hover:underline" href={`/design-studio/${p.id}`}>
                        {p.name}
                      </Link>
                      <span className="block font-mono text-xs text-muted">{p.sku}</span>
                    </td>
                    <td className="px-4 py-2 text-xs">{PRODUCT_TYPE_LABELS[p.productType]}</td>
                    <td className="px-4 py-2">v{p.designVersion}</td>
                    <td className="px-4 py-2">{v ? <Badge tone={v.status === "APPROVED" ? "green" : v.status === "REJECTED" ? "burgundy" : "neutral"}>{DESIGN_STATUS_LABELS[v.status]}</Badge> : <Badge>Brief yok</Badge>}</td>
                    <td className="px-4 py-2">
                      <StatusBadge status={p.status} />
                    </td>
                    <td className="px-4 py-2">
                      <QcBadge status={p.qcStatus} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
