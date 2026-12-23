import Link from "next/link";
import { saveChannelStateAction, sendToShopifyAction } from "@/app/actions/channels";
import { ActionForm } from "@/components/settings-forms";
import { Badge, Card, CardHeader, EmptyState, Field, Input, LinkButton, Notice, Select } from "@/components/ui";
import { getRepository } from "@/lib/data";
import { CHANNEL_STATE_LABELS, CHANNEL_STATE_TONES, CHANNEL_STATES, channelProfit } from "@/lib/domain/channels";
import type { Product } from "@/lib/domain/types";
import { requireIntegration } from "@/lib/integrations";
import { channelProductOf } from "@/lib/services/channel-products";

const usd = (n: number | null) => (n === null ? "—" : n.toLocaleString("en-US", { style: "currency", currency: "USD" }));

/** Ürünün her satış kanalındaki durumu, kanal kârlılığı ve gönderim işlemleri. */
export async function ProductChannelsTab({ product }: { product: Product }) {
  const repo = await getRepository();
  const [channels, listings, cp, fees, shopify] = await Promise.all([
    repo.list("salesChannels"),
    repo.list("channelListings", { where: { productId: product.id } }),
    channelProductOf(repo, product),
    repo.getActiveFeeSchedule(),
    requireIntegration("shopify"),
  ]);
  const active = channels.filter((c) => c.active).reverse();
  return (
    <div className="space-y-6">
      {cp.problems.length > 0 && (
        <Notice title="Kanala göndermeden önce tamamlanacaklar">
          <ul className="list-disc pl-5" data-testid="channel-problems">
            {cp.problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </Notice>
      )}
      {active.length === 0 && (
        <Card>
          <EmptyState title="Etkin satış kanalı yok" action={<LinkButton href="/channels">Satış kanalları</LinkButton>} />
        </Card>
      )}
      {active.map((c) => {
        const l = listings.find((x) => x.channelId === c.id);
        const state = l?.state ?? "PREPARING";
        const rows = channelProfit(cp, c, fees);
        return (
          <Card key={c.id} data-channel={c.name}>
            <CardHeader
              title={c.name}
              description={c.priceAdjustmentPct ? `Fiyat farkı: %${c.priceAdjustmentPct > 0 ? "+" : ""}${c.priceAdjustmentPct}` : "Ürünün normal fiyatıyla"}
              action={<Badge tone={CHANNEL_STATE_TONES[state]}>{CHANNEL_STATE_LABELS[state]}</Badge>}
            />
            {rows.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-ivory-2 text-left text-xs uppercase text-muted">
                    <tr>
                      <th className="px-4 py-2">Varyasyon</th>
                      <th className="px-4 py-2">Fiyat</th>
                      {c.kind === "ETSY" && cp.etsyDiscount > 0 && <th className="px-4 py-2">Alıcının ödediği</th>}
                      <th className="px-4 py-2">Katkı kârı</th>
                      <th className="px-4 py-2">Marj</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {rows.map((r) => (
                      <tr key={r.label}>
                        <td className="px-4 py-2">{r.label}</td>
                        <td className="px-4 py-2">{usd(r.price)}</td>
                        {c.kind === "ETSY" && cp.etsyDiscount > 0 && <td className="px-4 py-2">{usd(r.paid)}</td>}
                        <td className={r.profit !== null && r.profit < 0 ? "px-4 py-2 text-burgundy" : "px-4 py-2"}>{r.missing ? <span className="text-xs text-muted">{r.missing}</span> : usd(r.profit)}</td>
                        <td className="px-4 py-2">{r.marginPct === null ? "—" : `%${r.marginPct}`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {rows.some((r) => r.profit !== null) && fees.refundReservePct > 0 && (
              <p className="px-5 py-3 text-xs text-muted">Kâr; maliyet, kargo, kanal ücretleri ve %{Math.round(fees.refundReservePct * 1000) / 10} iade payı düşülerek hesaplanır.</p>
            )}
            {c.kind !== "ETSY" && cp.etsyDiscount > 0 && (
              <p className="px-5 py-3 text-xs text-muted">
                Etsy&apos;deki %{Math.round(cp.etsyDiscount * 100)} indirim bu kanala taşınmaz. Aynı ödenen fiyatı istiyorsanız kanalın fiyat farkını değiştirin.
              </p>
            )}
            <div className="grid gap-6 border-t border-line p-5 lg:grid-cols-2">
              {c.kind === "SHOPIFY" && (
                <div className="space-y-3 text-sm">
                  {shopify.ok ? (
                    <ActionForm
                      action={sendToShopifyAction.bind(null, product.id, c.id)}
                      submitLabel={l?.externalId ? "Shopify'daki ürünü güncelle" : "Shopify'a taslak gönder"}
                      className="space-y-3"
                    >
                      <label className="flex items-start gap-2">
                        <input type="checkbox" name="confirm" className="mt-1" />
                        <span>
                          {l?.externalId
                            ? "Shopify'daki başlık, açıklama, etiket, varyasyon ve fiyatların buradakilerle değişmesini onaylıyorum."
                            : "Bu ürünün Shopify mağazama taslak olarak eklenmesini onaylıyorum."}
                        </span>
                      </label>
                    </ActionForm>
                  ) : (
                    <p className="text-muted">
                      Shopify bağlı değil. <Link href="/settings/integrations" className="text-teal underline">Ayarlar → Entegrasyonlar</Link>&apos;dan anahtarları girin ya da CSV ile ekleyin.
                    </p>
                  )}
                  {cp.problems.length === 0 && (
                    <a href={`/api/channels/${c.id}/shopify-csv/${product.id}`} className="inline-block text-teal underline" download>
                      Shopify CSV&apos;sini indir
                    </a>
                  )}
                  <p className="text-xs text-muted">Görseller gönderilmez; Shopify&apos;da taslağı açıp ekleyin.</p>
                  {l?.lastSentAt && <p className="text-xs text-muted">Son gönderim: {new Date(l.lastSentAt).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}</p>}
                </div>
              )}
              <ActionForm
                key={`${state}-${l?.externalUrl ?? ""}`}
                action={saveChannelStateAction.bind(null, product.id, c.id)}
                submitLabel="Durumu kaydet"
                resetOnSuccess={false}
                variant="secondary"
                className="grid gap-3 sm:grid-cols-2"
              >
                <Field label="Kanaldaki durum" htmlFor={`state-${c.id}`} hint="Sistem yayın yapmaz; siz teyit edersiniz.">
                  <Select id={`state-${c.id}`} name="state" defaultValue={state}>
                    {CHANNEL_STATES.filter((s) => s !== "SENT_DRAFT" || l?.externalId).map((s) => (
                      <option key={s} value={s}>
                        {CHANNEL_STATE_LABELS[s]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Ürün bağlantısı" htmlFor={`url-${c.id}`} hint={l?.externalId ? "“Hazırlanıyor” seçilirse kanaldaki ürünle bağ kaldırılır." : undefined}>
                  <Input
                    id={`url-${c.id}`}
                    name="externalUrl"
                    type="url"
                    maxLength={1000}
                    defaultValue={l?.externalUrl ?? (c.kind === "ETSY" && product.etsyListingId ? `https://www.etsy.com/listing/${product.etsyListingId}` : "")}
                    placeholder="https://…"
                  />
                </Field>
              </ActionForm>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
