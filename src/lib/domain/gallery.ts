/**
 * Etsy galeri planı (spec §21). Her görselin ayrı bir amacı vardır. Gerçek
 * fotoğraf gerektiren yuvalar (baskı detayı) yapay görselle doldurulmaz;
 * eksik olarak gösterilir. Teknik kartlar yalnızca doğrulanmış veriden ve
 * gerçek metin katmanıyla üretilir.
 */
import type { MockupAsset } from "./mockup-records";

export const GALLERY_SLOTS = ["HERO", "WIDE", "FLAT", "DETAIL", "SECONDARY", "SIZE_GUIDE", "MATERIAL_GUIDE", "SAMPLE_GUIDE"] as const;
export type GallerySlot = (typeof GALLERY_SLOTS)[number];

export const GALLERY_SLOT_INFO: Record<GallerySlot, { label: string; purpose: string }> = {
  HERO: { label: "1 · Ana görsel (hero)", purpose: "Arama sonucunda tıklanma; desen ana odak." },
  WIDE: { label: "2 · Geniş oda uygulaması", purpose: "Tüm duvarda ölçek ve tekrar." },
  FLAT: { label: "3 · Düz desen önizlemesi", purpose: "Deseni perspektifsiz, renkleri doğru gösterir." },
  DETAIL: { label: "4 · Gerçek baskı detayı", purpose: "Malzeme dokusu — yalnızca gerçek fotoğraf." },
  SECONDARY: { label: "5 · İkinci oda", purpose: "Farklı kullanım alanı." },
  SIZE_GUIDE: { label: "6 · Ölçü ve panel rehberi", purpose: "Ölçü belirsizliğini azaltır." },
  MATERIAL_GUIDE: { label: "7 · Malzeme karşılaştırması", purpose: "Doğrulanmış malzeme seçenekleri." },
  SAMPLE_GUIDE: { label: "8 · Numune / kurulum rehberi", purpose: "Sipariş ve kurulum adımları." },
};

export type SlotStatus = "READY" | "DRAFT" | "GENERATED" | "MISSING";

export interface GallerySlotPlan {
  slot: GallerySlot;
  status: SlotStatus;
  mockupId: string | null;
  /** Programatik kart / düz önizleme türü (sunucu üretir). */
  generated: "FLAT" | "SIZE_GUIDE" | "MATERIAL_GUIDE" | "SAMPLE_GUIDE" | null;
  note: string | null;
}

export interface GalleryInput {
  mockups: Pick<MockupAsset, "id" | "role" | "format" | "status" | "designVersion" | "createdAt">[];
  designVersion: number;
  hasArtwork: boolean;
  verifiedSizeCount: number;
  verifiedMaterialCount: number;
  hasSampleOption: boolean;
}

function bestMockup(input: GalleryInput, role: string, used: Set<string>) {
  const cands = input.mockups
    .filter((m) => m.role === role && m.format === "LANDSCAPE_4_3" && m.designVersion === input.designVersion && m.status !== "ARCHIVED" && m.status !== "QC_FAILED" && !used.has(m.id))
    .sort((a, b) => Number(b.status === "APPROVED") - Number(a.status === "APPROVED") || b.createdAt.localeCompare(a.createdAt));
  return cands[0] ?? null;
}

export function buildGalleryPlan(input: GalleryInput): GallerySlotPlan[] {
  const used = new Set<string>();
  const fromMockup = (slot: GallerySlot, role: string, fallbackRole?: string): GallerySlotPlan => {
    const m = bestMockup(input, role, used) ?? (fallbackRole ? bestMockup(input, fallbackRole, used) : null);
    if (!m) return { slot, status: "MISSING", mockupId: null, generated: null, note: `Onaylı ${role} mockup yok (Mockup stüdyosu).` };
    used.add(m.id);
    return { slot, status: m.status === "APPROVED" ? "READY" : "DRAFT", mockupId: m.id, generated: null, note: m.status === "APPROVED" ? null : "Mockup henüz görsel kontrolden geçmedi." };
  };
  return [
    fromMockup("HERO", "HERO"),
    fromMockup("WIDE", "WIDE", "HERO"),
    input.hasArtwork
      ? { slot: "FLAT", status: "GENERATED", mockupId: null, generated: "FLAT", note: "Orijinal dosyadan değiştirilmeden üretilir." }
      : { slot: "FLAT", status: "MISSING", mockupId: null, generated: null, note: "Kaynak desen dosyası yok." },
    { slot: "DETAIL", status: "MISSING", mockupId: null, generated: null, note: "Gerçek baskı fotoğrafı yok. Yapay yakın çekim gerçek doku fotoğrafı olarak kullanılamaz." },
    fromMockup("SECONDARY", "SECONDARY"),
    input.verifiedSizeCount
      ? { slot: "SIZE_GUIDE", status: "GENERATED", mockupId: null, generated: "SIZE_GUIDE", note: "Yalnızca doğrulanmış ölçülerle." }
      : { slot: "SIZE_GUIDE", status: "MISSING", mockupId: null, generated: null, note: "Doğrulanmış ölçü yok." },
    input.verifiedMaterialCount
      ? { slot: "MATERIAL_GUIDE", status: "GENERATED", mockupId: null, generated: "MATERIAL_GUIDE", note: "Yalnızca doğrulanmış malzeme ve iddialarla." }
      : { slot: "MATERIAL_GUIDE", status: "MISSING", mockupId: null, generated: null, note: "Doğrulanmış malzeme yok." },
    { slot: "SAMPLE_GUIDE", status: "GENERATED", mockupId: null, generated: "SAMPLE_GUIDE", note: input.hasSampleOption ? "Numune seçeneği ve sipariş adımları." : "Sipariş ve kurulum adımları (numune seçeneği yok)." },
  ];
}

export const galleryReadyCount = (plan: GallerySlotPlan[]) => plan.filter((s) => s.status === "READY" || s.status === "GENERATED").length;
