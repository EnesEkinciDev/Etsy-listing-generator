"use server";
import { z } from "zod";
import { requireAnyModule } from "@/lib/auth/access";
import { audit, getRepository } from "@/lib/data";
import { getActiveShop } from "@/lib/data/shops";
import { generateText } from "@/lib/ai/text";
import type { TextImage } from "@/lib/ai/providers";
import { IMAGE_LISTING_MAX_IMAGES, parseImageDataUrl } from "@/lib/domain/figure-image-listing";
import { selectableWallpaperCommands, wallpaperPlaybook } from "@/lib/domain/wallpaper-playbook";
import { wallpaperCatalogOf, composeQuickWallpaperPrompt, QUICK_WALLPAPER_AI_NOTE, quickWallpaperFacts, WALLPAPER_FULL_LISTING_ID } from "@/lib/domain/wallpaper-quick-listing";

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((v) => v || null);
const inches = z.number().positive().max(1000).nullable();

const schema = z.object({
  command: z.string().trim().min(1).max(40),
  fields: z.object({
    name: text(160),
    kind: z.enum(["SEAMLESS", "MURAL"]).nullable(),
    primaryKeyword: text(160),
    style: text(160),
    targetRoom: text(160),
    motifs: text(600),
    palette: text(400),
    background: text(160),
    repeatWidthIn: inches,
    repeatHeightIn: inches,
    sizes: text(800),
    materials: text(600),
    sizeLabels: z.array(z.string().trim().min(1).max(120)).max(60).optional(),
    materialLabels: z.array(z.string().trim().min(1).max(160)).max(40).optional(),
    notes: text(2000),
    currentTitle: text(200),
    currentTags: text(600),
    currentDescription: text(8000),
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

export type QuickWallpaperInput = z.input<typeof schema>;

export type QuickWallpaperResult = { ok: true; text: string; provider: string; model: string; skipped: string[] } | { ok: false; error: string; details?: string[] };

/**
 * Görselden duvar kâğıdı ilanı (AI). Ürün kartı açılmaz, hiçbir şey kaydedilmez veya yayımlanmaz:
 * Vesper Fern ana talimatı + seçilen prompt + görseller görsel destekli AI'ya gider, taslak metin döner.
 */
export async function generateQuickWallpaperListingAction(input: QuickWallpaperInput): Promise<QuickWallpaperResult> {
  await requireAnyModule("listings", "products");
  const repo = await getRepository();
  const shop = await getActiveShop();
  if (shop.businessType !== "WALLPAPER_POD") return { ok: false, error: "Bu form duvar kâğıdı mağazaları içindir; figür formunu kullanın." };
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
  const def = wallpaperPlaybook(brand?.wallpaperPlaybookVersion ?? null);
  if (!def.systemMessage) return { ok: false, error: "Seçili kural seti (önceki düzen) prompt içermiyor. AI talimatları sayfasından vf-gemini-1.0'ı seçin." };
  if (v.command !== WALLPAPER_FULL_LISTING_ID && !selectableWallpaperCommands(def.version).some((c) => c.id === v.command))
    return { ok: false, error: "Bu prompt seçili kural setinde yok." };
  // Doğrulama durumu istemciden değil, kayıtlı ölçü/malzemeden gelir
  const [allSizes, materials] = await Promise.all([repo.listSizes(), repo.listMaterials()]);
  const facts = quickWallpaperFacts(
    v.fields,
    v.images.map(({ name, width, height }) => ({ name, width, height })),
    wallpaperCatalogOf(allSizes, materials),
  );
  const prompt = composeQuickWallpaperPrompt(v.command, facts, def.version);

  const result = await generateText({ system: prompt.system, user: `${prompt.user}\n\n${QUICK_WALLPAPER_AI_NOTE}`, maxTokens: 8000, images });
  if (!result.ok) {
    if ("noProvider" in result)
      return { ok: false, error: "AI sağlayıcı anahtarı girilmedi. Ayarlar → Entegrasyonlar'dan Google Gemini (ücretsiz, görsel destekli) veya Claude ekleyin." };
    await audit("wallpaper.quick_listing_ai_failed", "shop", shop.id, {
      command: v.command,
      images: images.length,
      attempts: result.attempts.map((a) => ({ provider: a.provider, error: a.error })),
    });
    return { ok: false, error: "Görsel destekli hiçbir AI sağlayıcısı yanıt veremedi.", details: result.attempts.map((a) => `${a.provider} (${a.model}): ${a.error}`) };
  }
  const skipped = result.attempts.filter((a) => !a.ok).map((a) => `${a.provider}: ${a.error}`);
  await audit("wallpaper.quick_listing_ai", "shop", shop.id, { command: v.command, images: images.length, provider: result.provider, model: result.model, version: def.version });
  return { ok: true, text: result.text, provider: result.provider, model: result.model, skipped };
}
