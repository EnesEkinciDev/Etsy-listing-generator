import Link from "next/link";
import { StatusBadge } from "@/components/badges";
import { IntegrationStatus } from "@/components/research/shared";
import { Badge, Card, EmptyState, LinkButton, PageHeader } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { LISTING_VERSION_STATUS_LABELS, type ListingVersion } from "@/lib/domain/listing-records";
import { isFigureType, isWallpaperType } from "@/lib/domain/shops";
import { PRODUCT_TYPE_LABELS } from "@/lib/domain/types";

export const metadata = { title: "Etsy ilanları" };

export default async function ListingsPage() {
  const repo = await getRepository();
  const [products, listings, versions] = await Promise.all([repo.listProducts({}), repo.list("etsyListings", { limit: 2000 }), repo.list("listingVersions", { limit: 5000 })]);
  // 3D figürlerin ilan taslağı ürün sayfasındaki İlan sekmesindedir (duvar kâğıdı motoru figür metni üretmez)
  const figures = products.filter((p) => p.status !== "ARCHIVED" && isFigureType(p.productType));
  const active = products.filter((p) => p.status !== "ARCHIVED" && isWallpaperType(p.productType));
  const general = products.filter((p) => p.status !== "ARCHIVED" && p.productType === "GENERAL");
  const latest = new Map<string, ListingVersion>();
  for (const v of versions) if (!latest.has(v.listingId) || latest.get(v.listingId)!.version < v.version) latest.set(v.listingId, v);

  return (
    <div className="max-w-7xl">
      <PageHeader
        title="Etsy ilanları"
        description="Her ürün için Etsy başlığı, 13 tag, açıklama, alt text ve görsel sırası. Müşteri metnine yalnızca doğrulanmış bilgiler girer; onayladığınız sürümü Etsy'ye aktarırsınız."
      />
      <div className="mb-6">
        <IntegrationStatus keys={["etsy", "anthropic"]}>
          Etsy API bağlı olmadığı için sistem Etsy&apos;ye ilan göndermez ve yayın yapmış gibi davranmaz. Onaylı ilanı export paketi (ZIP) olarak indirip Etsy&apos;ye kendiniz
          yüklersiniz. Metin motoru kural tabanlıdır; Claude anahtarı girildiğinde iyileştirme katmanı eklenebilir.
        </IntegrationStatus>
      </div>
      {figures.length > 0 && (
        <p className="mb-4 text-sm text-muted">
          Bu mağazadaki {figures.length} figür ürününün ilan taslağı ürün sayfasındaki <span className="font-medium">İlan</span> sekmesindedir.
        </p>
      )}
      {general.length > 0 && (
        <p className="mb-4 text-sm text-muted">
          Diğer çeşitlerdeki {general.length} ürünün başlık, açıklama ve etiketleri ürün sayfasındaki <span className="font-medium">Ürün bilgisi</span> sekmesindedir.
        </p>
      )}
      <p className="mb-4 text-sm text-muted">
        Ürün eklemeden ilan mı? <Link className="font-medium text-teal hover:underline" href="/listings/new">İlan oluştur</Link> sayfasında görseli yükleyin; AI görseli inceleyip taslağı
        hazırlar.
      </p>
      <Card>
        {active.length === 0 ? (
          <EmptyState
            title="Ürün yok"
            action={
              <div className="flex gap-2">
                <LinkButton href="/listings/new">Ürünsüz ilan oluştur</LinkButton>
                <LinkButton href="/products/new" variant="secondary">
                  Ürün oluştur
                </LinkButton>
              </div>
            }
          />
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
              <tr>
                <th className="px-4 py-2">Ürün</th>
                <th className="px-4 py-2">Tip</th>
                <th className="px-4 py-2">İlan</th>
                <th className="px-4 py-2">Doğrulama</th>
                <th className="px-4 py-2">Ürün durumu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {active.map((p) => {
                const l = listings.find((x) => x.productId === p.id);
                const v = l ? latest.get(l.id) : undefined;
                const errors = v && "issues" in v.validationReport ? v.validationReport.issues.filter((i) => i.level === "error").length : null;
                return (
                  <tr key={p.id} data-listing-product={p.sku}>
                    <td className="px-4 py-2">
                      <Link className="font-medium text-teal hover:underline" href={`/listings/${p.id}`}>
                        {p.name}
                      </Link>
                      <span className="block font-mono text-xs text-muted">{p.sku}</span>
                    </td>
                    <td className="px-4 py-2 text-xs">{PRODUCT_TYPE_LABELS[p.productType]}</td>
                    <td className="px-4 py-2 text-xs">{v ? <Badge tone={v.status === "APPROVED" ? "green" : v.status === "VALIDATED" ? "amber" : "neutral"}>v{v.version} · {LISTING_VERSION_STATUS_LABELS[v.status]}</Badge> : <Badge>İlan yok</Badge>}</td>
                    <td className="px-4 py-2 text-xs">{errors === null ? "—" : errors === 0 ? <span className="text-[#2e6b3a]">Hata yok</span> : <span className="text-burgundy">{errors} hata</span>}</td>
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
    </div>
  );
}
