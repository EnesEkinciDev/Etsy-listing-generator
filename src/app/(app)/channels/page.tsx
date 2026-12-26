import Link from "next/link";
import { createChannelAction, testShopifyAction, updateChannelAction } from "@/app/actions/channels";
import { ChannelFields } from "@/components/channels/channel-fields";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Card, CardHeader, EmptyState, Field, LinkButton, PageHeader, Select } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { CHANNEL_KIND_LABELS, CHANNEL_KINDS, CHANNEL_STATE_LABELS, CHANNEL_STATE_TONES } from "@/lib/domain/channels";
import { requireIntegration } from "@/lib/integrations";

export const metadata = { title: "Satış kanalları" };

export default async function ChannelsPage() {
  const repo = await getRepository();
  const [rows, listings, products, shopify] = await Promise.all([
    repo.list("salesChannels"),
    repo.list("channelListings"),
    repo.listProducts({}),
    requireIntegration("shopify"),
  ]);
  const channels = [...rows].reverse();
  const active = channels.filter((c) => c.active);
  const sellable = products.filter((p) => p.status !== "ARCHIVED");
  const kinds = CHANNEL_KINDS.filter((k) => k === "OTHER" || !channels.some((c) => c.kind === k));
  const stateOf = new Map(listings.map((l) => [`${l.productId}:${l.channelId}`, l]));
  const testShopifyForm = async () => {
    "use server";
    return testShopifyAction();
  };
  return (
    <div className="max-w-7xl">
      <PageHeader
        title="Satış kanalları"
        description="Ürünü bir kez hazırlayın, birden çok yerde satın. Her kanalın kendi fiyat farkı ve ücretleri vardır; ürünün kanal işlemleri ürün sayfasındaki Kanallar sekmesindedir."
      />
      <div className="grid gap-6 lg:grid-cols-2">
        {channels.map((c) => (
          <Card key={c.id} data-channel-card={c.name}>
            <CardHeader
              title={c.name}
              description={c.kind === "ETSY" ? "Ücretler mağazanın Etsy ücret tablosundan gelir." : c.kind === "SHOPIFY" ? "Ürünler onayınızla taslak olarak gönderilir." : "Fiyat, kâr ve yayın durumu takip edilir."}
              action={
                !c.active ? (
                  <Badge>Kapalı</Badge>
                ) : c.kind === "SHOPIFY" ? (
                  <Badge tone={shopify.ok ? "teal" : "amber"}>{shopify.ok ? "Anahtar girildi" : "Anahtar girilmedi"}</Badge>
                ) : (
                  <Badge tone="neutral">Elle takip</Badge>
                )
              }
            />
            {c.kind === "SHOPIFY" && (
              <div className="border-b border-line px-5 py-4 text-sm">
                {shopify.ok ? (
                  <ActionForm action={testShopifyForm} submitLabel="Bağlantıyı test et" variant="secondary" className="flex">
                    {null}
                  </ActionForm>
                ) : (
                  <p>
                    <Link href="/settings/integrations" className="text-teal underline">
                      Shopify anahtarlarını girin
                    </Link>
                    ; o zamana kadar ürünleri CSV olarak indirip Shopify&apos;a yükleyebilirsiniz.
                  </p>
                )}
              </div>
            )}
            <details className="p-5" open={false}>
              <summary className="cursor-pointer text-sm text-teal">Düzenle</summary>
              <ActionForm action={updateChannelAction.bind(null, c.id)} resetOnSuccess={false} className="mt-4 grid gap-4 sm:grid-cols-2">
                <ChannelFields c={c} id={c.id} />
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="active" defaultChecked={c.active} /> Bu kanalda satıyorum
                </label>
              </ActionForm>
            </details>
          </Card>
        ))}
      </div>

      <Card className="mt-6">
        <CardHeader title="Kanal ekle" description="Shopify'a ürün gönderilebilir. Diğer kanallarda fiyat, kâr ve yayın durumu takip edilir." />
        <div className="p-5">
          <ActionForm action={createChannelAction} submitLabel="Kanalı ekle" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Kanal türü" htmlFor="kind">
              <Select id="kind" name="kind">
                {kinds.map((k) => (
                  <option key={k} value={k}>
                    {CHANNEL_KIND_LABELS[k]}
                  </option>
                ))}
              </Select>
            </Field>
            <ChannelFields id="new" />
          </ActionForm>
        </div>
      </Card>

      <Card className="mt-6">
        <CardHeader title="Ürünler nerede?" />
        {sellable.length === 0 ? (
          <EmptyState title="Henüz ürün yok" action={<LinkButton href="/products/new">İlk ürünü oluştur</LinkButton>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="channel-matrix">
              <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
                <tr>
                  <th className="px-4 py-2">Ürün</th>
                  {active.map((c) => (
                    <th key={c.id} className="px-4 py-2">
                      {c.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {sellable.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2">
                      <Link href={`/products/${p.id}?tab=channels`} className="font-medium text-teal hover:underline">
                        {p.name}
                      </Link>
                      <span className="block font-mono text-xs text-muted">{p.sku}</span>
                    </td>
                    {active.map((c) => {
                      const l = stateOf.get(`${p.id}:${c.id}`);
                      return (
                        <td key={c.id} className="px-4 py-2">
                          {l ? <Badge tone={CHANNEL_STATE_TONES[l.state]}>{CHANNEL_STATE_LABELS[l.state]}</Badge> : <span className="text-muted">—</span>}
                          {l?.externalUrl && (
                            <a href={l.externalUrl} target="_blank" rel="noreferrer" className="ml-2 text-xs text-teal underline">
                              Aç
                            </a>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
