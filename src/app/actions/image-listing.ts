"use server";
import { z } from "zod";
import { requireAnyModule } from "@/lib/auth/access";
import { audit, getRepository } from "@/lib/data";
import { getActiveShop } from "@/lib/data/shops";
import { generateText } from "@/lib/ai/text";
import type { TextImage } from "@/lib/ai/providers";
import { figureCommand, playbookForShop } from "@/lib/domain/figure-playbook";
import { figureSettingsOf } from "@/lib/domain/figures";
import {
  composeImageListingPrompt,
  FULL_LISTING_ID,
  IMAGE_LISTING_AI_NOTE,
  IMAGE_LISTING_EDITIONS,
  IMAGE_LISTING_MAX_IMAGES,
  parseImageDataUrl,
} from "@/lib/domain/figure-image-listing";

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((v) => v || null);

const schema = z.object({
  command: z.string().trim().min(1).max(40),
  fields: z.object({
    model: text(160),
    character: text(160),
    franchise: text(160),
    designer: text(160),
    section: text(160),
    finishes: z.array(z.enum(["Unpainted", "Painted"])).max(2),
    sizes: text(400),
    sizeLabels: z.array(z.string().trim().min(1).max(60)).max(40).optional(),
    editions: z.array(z.enum(IMAGE_LISTING_EDITIONS)).max(2).optional(),
    notes: text(2000),
    extra: text(12000).optional(),
  }),
  images: z
    .array(
      z.object({
        name: z.string().trim().max(200),
        width: z.number().int().positive().max(20000).nullable(),
        height: z.number().int().positive().max(20000).nullable(),
        dataUrl: z.string().max(5_000_000),
      }),
    )
    .min(1, "En az bir görsel ekleyin; ilan görsellerden çıkarılır.")
    .max(IMAGE_LISTING_MAX_IMAGES, `En fazla ${IMAGE_LISTING_MAX_IMAGES} görsel ekleyebilirsiniz.`),
});

export type ImageListingInput = z.input<typeof schema>;

export type ImageListingResult =
  | { ok: true; text: string; provider: string; model: string; skipped: string[] }
  | { ok: false; error: string; details?: string[] };

/**
 * Görselden figür ilanı (AI). Ürün kartı açılmaz, hiçbir şey kaydedilmez veya yayımlanmaz:
 * kural seti komutu + görseller görsel destekli sağlayıcıya gider, AI görselleri inceleyip taslak yazar.
 */
export async function generateImageListingAction(input: ImageListingInput): Promise<ImageListingResult> {
  await requireAnyModule("listings", "products");
  const repo = await getRepository();
  const shop = await getActiveShop();
  if (shop.businessType !== "FIGURE_3D") return { ok: false, error: "Bu form 3D figür mağazaları içindir; duvar kâğıdı formunu kullanın." };
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz bilgi." };
  const v = parsed.data;

  const images: TextImage[] = [];
  let total = 0;
  for (const im of v.images) {
    const r = parseImageDataUrl(im.dataUrl);
    if (!r.ok) return { ok: false, error: `${im.name || "Görsel"}: ${r.error}` };
    total += r.bytes;
    images.push(r.image);
  }
  if (total > 4 * 1024 * 1024) return { ok: false, error: "Görsellerin toplamı 4 MB'ı aşıyor; daha az görsel seçin." };

  const brand = await repo.getBrandSettings().catch(() => null);
  const profile = playbookForShop(shop.name, brand ? figureSettingsOf(brand).playbookVersion : null);
  const cmd = figureCommand(v.command === FULL_LISTING_ID ? "listing" : v.command, profile.version);
  if (!cmd) return { ok: false, error: "Bu komut seçili kural setinde yok." };
  const prompt = composeImageListingPrompt(v.command, v.fields, v.images.map(({ name, width, height }) => ({ name, width, height })), profile, cmd.inputs);

  const result = await generateText({ system: prompt.system, user: `${prompt.user}\n\n${IMAGE_LISTING_AI_NOTE}`, maxTokens: 8000, images });
  if (!result.ok) {
    if ("noProvider" in result) return { ok: false, error: "AI sağlayıcı anahtarı girilmedi. Ayarlar → Entegrasyonlar'dan Google Gemini (ücretsiz, görsel destekli) veya Claude ekleyin." };
    await audit("figure.image_listing_ai_failed", "shop", shop.id, { command: v.command, images: images.length, attempts: result.attempts.map((a) => ({ provider: a.provider, error: a.error })) });
    return { ok: false, error: "Görsel destekli hiçbir AI sağlayıcısı yanıt veremedi.", details: result.attempts.map((a) => `${a.provider} (${a.model}): ${a.error}`) };
  }
  const skipped = result.attempts.filter((a) => !a.ok).map((a) => `${a.provider}: ${a.error}`);
  await audit("figure.image_listing_ai", "shop", shop.id, { command: v.command, images: images.length, provider: result.provider, model: result.model, version: profile.version });
  return { ok: true, text: result.text, provider: result.provider, model: result.model, skipped };
}
