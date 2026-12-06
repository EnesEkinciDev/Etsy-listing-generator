/**
 * Mockup stüdyosu form/JSON doğrulamaları.
 */
import { z } from "zod";
import { isConvexQuad, type Pt, type Quad } from "@/lib/domain/mockup";
import { ROOM_SOURCES } from "@/lib/domain/mockup-records";
import { MOCKUP_ROLES, SCENE_KEYS } from "@/lib/domain/mockup-scenes";
import { optNumber, optText } from "@/lib/forms";

const point = z.tuple([z.number().finite(), z.number().finite()]);
const polygon = z.array(point).min(3, "Poligon en az 3 nokta olmalı.").max(64, "Poligon en fazla 64 nokta olabilir.");

export const templateMetaSchema = z.object({
  name: optText(120),
  scene: z.enum(SCENE_KEYS, { error: "Sahne seçin." }),
  roomSource: z.enum(ROOM_SOURCES, { error: "Oda görselinin kaynağını seçin." }),
  wallWidthIn: optNumber({ min: 6, max: 600, label: "Duvar genişliği" }),
  wallHeightIn: optNumber({ min: 6, max: 300, label: "Duvar yüksekliği" }),
  wallDimsApproximate: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()),
  notes: optText(1000),
});

/** Editörden gelen geometri (oda pikseli koordinatında). */
export function geometrySchema(roomW: number, roomH: number) {
  // Köşeler kadrajın biraz dışında olabilir (duvar kadrajdan taşıyorsa), ama makul sınırda
  const inRange = (p: Pt) => p[0] >= -roomW * 0.5 && p[0] <= roomW * 1.5 && p[1] >= -roomH * 0.5 && p[1] <= roomH * 1.5;
  return z
    .object({
      wallQuad: z.tuple([point, point, point, point]),
      wallPolygon: polygon.nullable(),
      occlusionPolygons: z.array(polygon).max(20, "En fazla 20 mobilya maskesi."),
    })
    .superRefine((g, ctx) => {
      if (!g.wallQuad.every(inRange)) ctx.addIssue({ code: "custom", message: "Duvar köşeleri oda görselinden çok uzakta." });
      if (!isConvexQuad(g.wallQuad as Quad))
        ctx.addIssue({ code: "custom", message: "Duvar köşeleri geçersiz: sırası sol-üst, sağ-üst, sağ-alt, sol-alt olmalı ve dörtgen kendini kesmemeli." });
      for (const poly of [g.wallPolygon ?? [], ...g.occlusionPolygons]) if (!poly.every(inRange)) ctx.addIssue({ code: "custom", message: "Maske noktaları oda görselinin dışında." });
    });
}

export const cropSchema = z.object({
  centerX: z.number().min(0).max(1).nullable(),
  centerY: z.number().min(0).max(1).nullable(),
  zoom: z.number().min(1).max(4),
});

export const mockupParamsSchema = z.object({
  templateId: z.string().min(1, "Oda şablonu seçin."),
  assetId: z.string().min(1, "Kaynak desen dosyası seçin."),
  role: z.enum(MOCKUP_ROLES),
  format: z.enum(["LANDSCAPE_4_3", "SQUARE_1_1", "PORTRAIT_2_3"]),
  scale: z.number().min(0.25, "Ölçek en az 0.25.").max(4, "Ölçek en fazla 4."),
  offsetXIn: z.number().min(-1000).max(1000),
  offsetYIn: z.number().min(-1000).max(1000),
  lightingIntensity: z.number().min(0).max(1),
  crop: cropSchema,
  muralSizeId: z.string().nullable(),
});
export type MockupParamsInput = z.infer<typeof mockupParamsSchema>;

export const mockupReviewSchema = z
  .object({
    decision: z.enum(["pass", "fail"], { error: "Görsel kontrol sonucunu seçin." }),
    note: optText(1000),
    lighting: z.preprocess((v) => v === "on", z.boolean()),
    realism: z.preprocess((v) => v === "on", z.boolean()),
    motif: z.preprocess((v) => v === "on", z.boolean()),
    occlusion: z.preprocess((v) => v === "on", z.boolean()),
    square: z.preprocess((v) => v === "on", z.boolean()),
  })
  .superRefine((r, ctx) => {
    if (r.decision === "pass" && !(r.lighting && r.realism && r.motif && r.occlusion && r.square))
      ctx.addIssue({ code: "custom", message: "Onaylamak için kontrol listesindeki tüm maddeleri işaretleyin." });
    if (r.decision === "fail" && !r.note) ctx.addIssue({ code: "custom", message: "Reddederken sorunu kısaca yazın." });
  });
