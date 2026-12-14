"use client";
import { useMemo, useRef, useState, useTransition } from "react";
import { generateImageListingAction, type ImageListingResult } from "@/app/actions/image-listing";
import { CopyButton } from "@/components/design/copy-button";
import { Badge, Button, Field, Input, Notice, Select, Textarea } from "@/components/ui";
import { composeFigureCommandPrompt, playbookVersion, profileForPrompt, type FigurePlaybookProfile } from "@/lib/domain/figure-playbook";
import {
  IMAGE_LISTING_COMMAND_IDS,
  IMAGE_LISTING_MAX_IMAGES,
  imageListingInputs,
  parseSizeList,
  type ImageListingCommandId,
  type ImageListingFields,
} from "@/lib/domain/figure-image-listing";

interface Picked {
  name: string;
  width: number | null;
  height: number | null;
  dataUrl: string;
}

/** Uzun kenarı en fazla 1600 px olacak şekilde JPEG'e küçültür (sunucuya ve AI'ya giden boyut). */
async function shrink(file: File): Promise<Picked> {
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

const EMPTY: ImageListingFields = { model: null, character: null, franchise: null, designer: null, section: null, finishes: [], sizes: null, notes: null };

/**
 * Görselden figür ilanı: ürün kartı açmadan görsel + kısa bilgi → kural seti komutu.
 * Prompt her zaman kopyalanabilir (anahtarsız çalışır); görsel destekli AI anahtarı
 * varsa taslak doğrudan burada üretilir. Kayıt ve yayın yok.
 */
export function ImageListingStudio({ profile, aiProviders }: { profile: FigurePlaybookProfile; aiProviders: string[] }) {
  const def = playbookVersion(profile.version);
  const commands = def.commands.filter((c) => (IMAGE_LISTING_COMMAND_IDS as readonly string[]).includes(c.id));
  const [command, setCommand] = useState<ImageListingCommandId>(commands.some((c) => c.id === "short") ? "short" : "listing");
  const [fields, setFields] = useState<ImageListingFields>(EMPTY);
  const [images, setImages] = useState<Picked[]>([]);
  const [pickError, setPickError] = useState<string | null>(null);
  const [result, setResult] = useState<ImageListingResult | null>(null);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  const set = <K extends keyof ImageListingFields>(k: K, v: ImageListingFields[K]) => setFields((f) => ({ ...f, [k]: v }));
  const meta = useMemo(() => images.map(({ name, width, height }) => ({ name, width, height })), [images]);
  const prompt = useMemo(
    () => composeFigureCommandPrompt(command, { inputs: imageListingInputs(fields, meta, profile), settings: profileForPrompt(profile) }, profile),
    [command, fields, meta, profile],
  );
  const sizes = useMemo(() => parseSizeList(fields.sizes, profile), [fields.sizes, profile]);

  async function onPick(list: FileList | null) {
    setPickError(null);
    if (!list?.length) return;
    const room = IMAGE_LISTING_MAX_IMAGES - images.length;
    const files = [...list].filter((f) => f.type.startsWith("image/")).slice(0, Math.max(0, room));
    if (list.length > room) setPickError(`En fazla ${IMAGE_LISTING_MAX_IMAGES} görsel eklenir; fazlası alınmadı.`);
    try {
      const picked = await Promise.all(files.map(shrink));
      setImages((cur) => [...cur, ...picked].slice(0, IMAGE_LISTING_MAX_IMAGES));
    } catch (e) {
      setPickError((e as Error).message);
    }
    if (fileRef.current) fileRef.current.value = "";
  }

  const finish = (f: "Unpainted" | "Painted", on: boolean) => set("finishes", on ? [...new Set([...fields.finishes, f])] : fields.finishes.filter((x) => x !== f));

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]" data-testid="image-listing">
      <div className="space-y-4">
        <Field label="Ürün görselleri" htmlFor="image-listing-files" hint={`JPEG, PNG veya WebP; en fazla ${IMAGE_LISTING_MAX_IMAGES}. Tarayıcıda 1600 px'e küçültülür.`}>
          <Input id="image-listing-files" ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => onPick(e.target.files)} />
        </Field>
        {pickError && <p className="text-sm text-red-700">{pickError}</p>}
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
                  <button type="button" className="text-red-700 hover:underline" onClick={() => setImages((cur) => cur.filter((_, j) => j !== i))}>
                    Kaldır
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Model / ürün adı" htmlFor="il-model">
            <Input id="il-model" value={fields.model ?? ""} onChange={(e) => set("model", e.target.value)} placeholder="ör. Orin the Wanderer" />
          </Field>
          <Field label="Karakter" htmlFor="il-character">
            <Input id="il-character" value={fields.character ?? ""} onChange={(e) => set("character", e.target.value)} />
          </Field>
          <Field label="Seri / evren" htmlFor="il-franchise">
            <Input id="il-franchise" value={fields.franchise ?? ""} onChange={(e) => set("franchise", e.target.value)} />
          </Field>
          <Field label="Tasarımcı" htmlFor="il-designer">
            <Input id="il-designer" value={fields.designer ?? ""} onChange={(e) => set("designer", e.target.value)} />
          </Field>
          <Field label="Mağaza bölümü" htmlFor="il-section">
            {profile.sections.length > 0 ? (
              <Select id="il-section" value={fields.section ?? ""} onChange={(e) => set("section", e.target.value || null)}>
                <option value="">Bilinmiyor</option>
                {profile.sections.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </Select>
            ) : (
              <Input id="il-section" value={fields.section ?? ""} onChange={(e) => set("section", e.target.value)} />
            )}
          </Field>
          <Field label="Bitiş" htmlFor="il-unpainted">
            <div className="flex gap-4 pt-2 text-sm">
              <label className="flex items-center gap-1">
                <input id="il-unpainted" type="checkbox" checked={fields.finishes.includes("Unpainted")} onChange={(e) => finish("Unpainted", e.target.checked)} /> Boyasız
              </label>
              <label className="flex items-center gap-1">
                <input type="checkbox" checked={fields.finishes.includes("Painted")} onChange={(e) => finish("Painted", e.target.checked)} /> Boyalı
              </label>
            </div>
          </Field>
        </div>
        <Field label="Boylar" htmlFor="il-sizes" hint="Virgülle ayırın, birim yazın: 6 in, 8 in, 30 cm. Birimsiz boy bilinmiyor sayılır.">
          <Input id="il-sizes" value={fields.sizes ?? ""} onChange={(e) => set("sizes", e.target.value)} />
        </Field>
        {sizes.length > 0 && (
          <p className="text-xs text-muted" data-testid="image-listing-sizes">
            {sizes.map((s) => (
              <Badge key={s.label} className="mr-1">
                {s.label}: {s.height_cm === null ? "boy bilinmiyor" : `${s.height_cm} cm · ${s.material ?? "malzeme bilinmiyor"}`}
              </Badge>
            ))}
          </p>
        )}
        <Field label="Notlar" htmlFor="il-notes" hint="Parça sayısı, kaide, kapsam dışı olanlar vb. Bilmediğinizi boş bırakın.">
          <Textarea id="il-notes" rows={3} value={fields.notes ?? ""} onChange={(e) => set("notes", e.target.value)} />
        </Field>
      </div>

      <div className="space-y-3">
        <div className="grid gap-3 md:grid-cols-[1fr_auto] md:items-end">
          <Field label="Komut" htmlFor="image-listing-command">
            <Select id="image-listing-command" value={command} onChange={(e) => setCommand(e.target.value as ImageListingCommandId)}>
              {commands.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.no} / {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <div className="flex flex-wrap gap-2">
            <CopyButton text={prompt.full} label="Tam promptu kopyala" />
            {aiProviders.length > 0 && (
              <Button
                type="button"
                disabled={pending || images.length === 0}
                onClick={() =>
                  start(async () => {
                    setResult(null);
                    setResult(await generateImageListingAction({ command, fields, images }));
                  })
                }
              >
                {pending ? "Oluşturuluyor…" : "AI ile oluştur"}
              </Button>
            )}
          </div>
        </div>
        {aiProviders.length === 0 ? (
          <Notice tone="amber" title="Görsel destekli AI anahtarı yok">
            Promptu kopyalayıp görsellerle birlikte Claude veya Gemini sohbetine yapıştırın. Doğrudan burada üretmek için Ayarlar → Entegrasyonlar&apos;dan Google Gemini
            (ücretsiz) veya Claude anahtarı ekleyin.
          </Notice>
        ) : (
          <p className="text-xs text-muted">
            AI ile oluştur görselleri şu sırayla dener: {aiProviders.join(" → ")}. {images.length === 0 && "Önce en az bir görsel ekleyin."}
          </p>
        )}
        {result && !result.ok && (
          <Notice tone="burgundy" title={result.error}>
            {result.details?.length ? (
              <ul className="list-disc pl-4">
                {result.details.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            ) : null}
          </Notice>
        )}
        {result?.ok && (
          <div className="space-y-2 rounded-md border border-line p-3" data-testid="image-listing-result">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium">
                Taslak · {result.provider} ({result.model})
              </p>
              <CopyButton text={result.text} label="Taslağı kopyala" />
            </div>
            <p className="text-xs text-muted">Kaydedilmedi ve yayımlanmadı. Etsy&apos;ye yüklemeden önce boy, malzeme ve iddiaları kontrol edin.</p>
            {result.skipped.length > 0 && <p className="text-xs text-muted">Atlanan: {result.skipped.join(" · ")}</p>}
            <pre className="max-h-[32rem] overflow-auto whitespace-pre-wrap rounded-md bg-ivory p-3 font-mono text-xs">{result.text}</pre>
          </div>
        )}
        <p className="text-xs text-muted">
          Kural seti {def.version}. Görseller prompta dosya adıyla girer; promptu kopyalarsanız görselleri sohbete ayrıca ekleyin.
        </p>
        <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-md bg-ivory p-3 font-mono text-xs" data-testid="image-listing-prompt">
          {prompt.user}
        </pre>
        <details className="text-sm">
          <summary className="cursor-pointer text-teal">Sistem mesajı ({def.version})</summary>
          <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-md bg-ivory p-3 font-mono text-xs">{prompt.system}</pre>
        </details>
      </div>
    </div>
  );
}
