import "server-only";
/**
 * Kural tabanlı "Bugünün işleri" listesi. AI Daily Brief (Faz 8) gelene kadar
 * yalnızca sistemdeki GERÇEK kayıtlardan türetilir; tahmin veya uydurma içermez.
 * Her öneri: gerekçe, veri kaynağı, beklenen etki, güven seviyesi.
 */
import type { Repository } from "@/lib/data/repository";

export interface BriefItem {
  title: string;
  reason: string;
  source: string;
  impact: string;
  confidence: "Yüksek" | "Orta" | "Düşük";
  href: string;
}

export async function buildTaskBrief(repo: Repository): Promise<BriefItem[]> {
  const [products, materials, sizes, fees, brand] = await Promise.all([
    repo.listProducts({}),
    repo.listMaterials(),
    repo.listSizes(),
    repo.getActiveFeeSchedule(),
    repo.getBrandSettings(),
  ]);
  const items: BriefItem[] = [];

  if (fees.verification !== "VERIFIED")
    items.push({
      title: "Etsy ücret tablosunu doğrula",
      reason: "Tüm kârlılık hesapları doğrulanmamış varsayılan oranlarla yapılıyor.",
      source: "Ayarlar → Üretim & ücretler",
      impact: "Fiyat ve marj hesaplarının güvenilirliği",
      confidence: "Yüksek",
      href: "/settings/production",
    });

  const unverifiedMaterials = materials.filter((m) => m.active && m.verification !== "VERIFIED");
  if (unverifiedMaterials.length)
    items.push({
      title: `${unverifiedMaterials.length} malzemeyi Printseekers belgeleriyle doğrula`,
      reason: "Doğrulanmamış malzemeli ürünler yayına hazır sayılmaz ve müşteri açıklamasına iddia eklenmez.",
      source: "Malzeme kataloğu",
      impact: "Yayın engelinin kalkması",
      confidence: "Yüksek",
      href: "/settings/production",
    });

  const muralCount = sizes.filter((s) => s.kind === "MURAL").length;
  if (muralCount < 12)
    items.push({
      title: `Eksik mural ölçülerini tamamla (${muralCount}/12)`,
      reason: "Markanın 12 mural ölçüsünden yalnızca bir kısmı sistemde. Eksikler tahmin edilmez.",
      source: "Ölçü kataloğu",
      impact: "Mural varyasyonlarının eksiksiz kurulması",
      confidence: "Yüksek",
      href: "/settings/production",
    });

  if (brand.workingTargets.verification !== "VERIFIED")
    items.push({
      title: "28 × 42 in master repeat hedefini Printseekers ile doğrula",
      reason: "Panel genişliği ve tekrar ölçüsü üretim partneri onaylayana kadar çalışma hedefidir.",
      source: "Marka ayarları",
      impact: "Baskı dosyası hazırlığının doğruluğu",
      confidence: "Yüksek",
      href: "/settings",
    });

  for (const p of products.filter((x) => x.status !== "ARCHIVED").slice(0, 50)) {
    const [variants, artwork] = await Promise.all([repo.listVariants(p.id), repo.listArtwork(p.id)]);
    if (!artwork.some((a) => a.stage === "ORIGINAL"))
      items.push({
        title: `${p.sku} için orijinal artwork yükle`,
        reason: "Ürünün kilitli kaynak dosyası yok; QC ve mockup aşamaları başlayamaz.",
        source: `Ürün ${p.sku}`,
        impact: "Ürünün üretim hattına girmesi",
        confidence: "Yüksek",
        href: `/products/${p.id}?tab=design`,
      });
    const missingCost = variants.filter((v) => v.productionCost === null || v.shippingCost === null).length;
    if (variants.length === 0)
      items.push({
        title: `${p.sku} için varyasyonları tanımla`,
        reason: "Malzeme × ölçü varyasyonu yok; fiyatlandırma yapılamaz.",
        source: `Ürün ${p.sku}`,
        impact: "Fiyat doğrulaması",
        confidence: "Yüksek",
        href: `/products/${p.id}?tab=variants`,
      });
    else if (missingCost)
      items.push({
        title: `${p.sku}: ${missingCost} varyasyonun maliyeti eksik`,
        reason: "Maliyeti bilinmeyen varyasyon için katkı kârı hesaplanamaz.",
        source: `Ürün ${p.sku} varyasyonları`,
        impact: "Negatif marjlı satışın önlenmesi",
        confidence: "Yüksek",
        href: `/products/${p.id}?tab=variants`,
      });
  }
  return items.slice(0, 12);
}
