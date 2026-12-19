"use client";
import { useRef, useState } from "react";
import { Field, Input } from "@/components/ui";
import { IMAGE_LISTING_MAX_IMAGES } from "@/lib/domain/figure-image-listing";

export interface PickedImage {
  name: string;
  width: number | null;
  height: number | null;
  dataUrl: string;
}

/** Uzun kenarı en fazla 1600 px olacak şekilde JPEG'e küçültür (sunucuya ve AI'ya giden boyut). */
async function shrink(file: File): Promise<PickedImage> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Görsel açılamadı."));
      el.src = url;
    });
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Tarayıcı görseli işleyemedi.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return { name: file.name, width: img.naturalWidth, height: img.naturalHeight, dataUrl: canvas.toDataURL("image/jpeg", 0.85) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * İlanın kaynağı olan ürün görselleri: tarayıcıda küçültülür, yalnız bu sayfada tutulur
 * (sunucuya yalnız "AI ile oluştur" ile gider, kaydedilmez).
 */
export function ImagePicker({ images, onChange, label = "Ürün görselleri" }: { images: PickedImage[]; onChange: (next: PickedImage[]) => void; label?: string }) {
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function onPick(list: FileList | null) {
    setError(null);
    if (!list?.length) return;
    const room = IMAGE_LISTING_MAX_IMAGES - images.length;
    const files = [...list].filter((f) => f.type.startsWith("image/")).slice(0, Math.max(0, room));
    if (list.length > room) setError(`En fazla ${IMAGE_LISTING_MAX_IMAGES} görsel eklenir; fazlası alınmadı.`);
    try {
      const picked = await Promise.all(files.map(shrink));
      onChange([...images, ...picked].slice(0, IMAGE_LISTING_MAX_IMAGES));
    } catch (e) {
      setError((e as Error).message);
    }
    if (fileRef.current) fileRef.current.value = "";
  }

  return (
    <div className="space-y-2">
      <Field
        label={label}
        htmlFor="image-listing-files"
        hint={`JPEG, PNG veya WebP; en fazla ${IMAGE_LISTING_MAX_IMAGES}. AI görselleri inceleyip ilanı yazar; aşağıdaki bilgiler isteğe bağlıdır.`}
      >
        <Input id="image-listing-files" ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => onPick(e.target.files)} />
      </Field>
      {error && <p className="text-sm text-red-700">{error}</p>}
      {images.length > 0 && (
        <ul className="grid grid-cols-3 gap-2" data-testid="image-listing-thumbs">
          {images.map((im, i) => (
            <li key={`${im.name}-${i}`} className="relative overflow-hidden rounded-md border border-line bg-ivory">
              {/* eslint-disable-next-line @next/next/no-img-element -- yerel önizleme (data URL) */}
              <img src={im.dataUrl} alt={im.name} className="aspect-square w-full object-cover" />
              <div className="flex items-center justify-between gap-1 px-2 py-1 text-xs">
                <span className="truncate" title={im.name}>
                  {i + 1}. {im.name}
                </span>
                <button type="button" className="text-red-700 hover:underline" onClick={() => onChange(images.filter((_, j) => j !== i))}>
                  Kaldır
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
