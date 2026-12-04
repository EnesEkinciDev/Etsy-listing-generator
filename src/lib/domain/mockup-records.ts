/**
 * Mockup kayıt tipleri (mockup_templates / mockup_jobs / mockup_assets).
 */
import type { CropParams, Pt, Quad } from "./mockup";
import type { MockupFormat, MockupRole, SceneKey } from "./mockup-scenes";

export const ROOM_SOURCES = ["AI_GENERATED", "REAL_PHOTO", "LICENSED_STOCK"] as const;
export type RoomSource = (typeof ROOM_SOURCES)[number];
export const ROOM_SOURCE_LABELS: Record<RoomSource, string> = {
  AI_GENERATED: "AI ile üretilmiş oda",
  REAL_PHOTO: "Gerçek fotoğraf (kendi çekimim)",
  LICENSED_STOCK: "Lisanslı stok fotoğraf",
};

export interface MockupTemplate {
  id: string;
  name: string | null;
  scene: SceneKey | string;
  roomImagePath: string | null;
  roomImageSha256: string | null;
  roomWidthPx: number | null;
  roomHeightPx: number | null;
  roomImageIsAiGenerated: boolean;
  roomSource: RoomSource;
  /** Oda görseli koordinatında 4 köşe. */
  wallQuad: Quad | null;
  /** İsteğe bağlı duvar poligonu (pencere/kapı kenarı vb.). Yoksa dörtgen maske olur. */
  wallPolygon: Pt[] | null;
  /** Mobilya / obje maskeleri (oda koordinatı). */
  occlusionPolygons: Pt[][];
  wallWidthIn: number | null;
  wallHeightIn: number | null;
  /** Duvar ölçüsü tahmini mi? Tahminse mockup "approximate scale" uyarısı taşır. */
  wallDimsApproximate: boolean;
  stylingTags: string[];
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MockupParams {
  role: MockupRole;
  format: MockupFormat;
  /** Desen ölçeği; 1 = fiziksel tekrar ölçüsü. */
  scale: number;
  offsetXIn: number;
  offsetYIn: number;
  lightingIntensity: number;
  crop: CropParams;
  /** Mural fiziksel ölçüsü (seçilen mural boyutu). */
  muralWidthIn: number | null;
  muralHeightIn: number | null;
  muralSizeId: string | null;
}

/** Üretim anındaki şablon anlık görüntüsü (şablon sonradan değişse de iz korunur). */
export interface TemplateSnapshot {
  templateId: string;
  roomImageSha256: string | null;
  roomSource: RoomSource;
  wallQuad: Quad;
  wallPolygon: Pt[] | null;
  occlusionPolygons: Pt[][];
  wallWidthIn: number;
  wallHeightIn: number;
  wallDimsApproximate: boolean;
}

export const JOB_STATUSES = ["QUEUED", "RUNNING", "SUCCEEDED", "FAILED", "CANCELLED", "NEEDS_APPROVAL"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export interface MockupJob {
  id: string;
  productId: string;
  templateId: string | null;
  sourceAssetId: string;
  sourceSha256: string;
  params: MockupParams & { template: TemplateSnapshot; renderer: string; outputQuad?: Quad; mapping?: Record<string, unknown> };
  status: JobStatus;
  error: string | null;
  attempts: number;
  createdAt: string;
  finishedAt: string | null;
}

export const MOCKUP_STATUSES = ["DRAFT", "COMPOSITED", "QC_FAILED", "APPROVED", "ARCHIVED"] as const;
export type MockupStatus = (typeof MOCKUP_STATUSES)[number];
export const MOCKUP_STATUS_LABELS: Record<MockupStatus, string> = {
  DRAFT: "Taslak",
  COMPOSITED: "Oluşturuldu · görsel kontrol bekliyor",
  QC_FAILED: "QC başarısız (taslak)",
  APPROVED: "Onaylandı",
  ARCHIVED: "Arşiv",
};

export interface MockupQcSummary {
  severe: number;
  warn: number;
  checks: number;
  fidelityMeanDiff: number | null;
  wallCoveragePct: number | null;
}

export interface MockupAsset {
  id: string;
  mockupJobId: string;
  productId: string;
  templateId: string | null;
  designVersion: number;
  role: MockupRole;
  format: MockupFormat;
  storagePath: string;
  sha256: string | null;
  bytes: number | null;
  widthPx: number;
  heightPx: number;
  sourceSha256: string | null;
  status: MockupStatus;
  approximateScale: boolean;
  /** Oda görseli AI üretimi mi? Müşteriye gerçek kurulum fotoğrafı diye sunulamaz. */
  aiRoom: boolean;
  qcSummary: MockupQcSummary | Record<string, never>;
  createdAt: string;
}
