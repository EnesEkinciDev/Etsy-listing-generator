"use client";
import { useMemo, useState, useTransition } from "react";
import { generateImageListingAction, type ImageListingResult } from "@/app/actions/image-listing";
import { CopyButton } from "@/components/design/copy-button";
import { ImagePicker, type PickedImage } from "@/components/listings/image-picker";
import { ModeToggle } from "@/components/listings/mode-toggle";
import { Badge, Button, Field, Input, Notice, Select, Textarea } from "@/components/ui";
import { playbookVersion, type FigurePlaybookProfile } from "@/lib/domain/figure-playbook";
import {
  composeImageListingPrompt,
  FULL_LISTING_ID,
  IMAGE_LISTING_EDITIONS,
  sizeTextOf,
  groupImageListingCommands,
  IMAGE_INPUT_KEYS,
  parseSizeList,
  type ImageListingFields,
} from "@/lib/domain/figure-image-listing";

/** Ürün kartı / görsel dışında kalan komut girdileri (ek metin alanının karşılığı). */
const textInputsOf = (inputs: readonly string[]) => inputs.filter((k) => !["product", "evidence", "settings", ...IMAGE_INPUT_KEYS].includes(k));

const EMPTY: ImageListingFields = {
  model: null,
  character: null,
  franchise: null,
  designer: null,
  section: null,
  finishes: [],
  sizes: null,
  notes: null,
};

/**
 * Görselden figür ilanı: ürün kartı açmadan görsel + isteğe bağlı kısa bilgi → kural seti komutu.
 * Prompt her zaman kopyalanabilir (anahtarsız çalışır); görsel destekli AI anahtarı varsa
 * AI görselleri inceleyip taslağı burada üretir. Kayıt ve yayın yok.
 */
export function ImageListingStudio({ profile, visionProviders, sizeOptions = [] }: { profile: FigurePlaybookProfile; visionProviders: string[]; sizeOptions?: string[] }) {
  const def = playbookVersion(profile.version);
  const groups = groupImageListingCommands(def.commands);
  const [mode, setMode] = useState<"full" | "single">("full");
  const [command, setCommand] = useState<string>(def.commands.some((c) => c.id === "short") ? "short" : "listing");
  const cmd = mode === "full" ? (def.commands.find((c) => c.id === "listing") ?? def.commands[0]) : (def.commands.find((c) => c.id === command) ?? def.commands[0]);
  const runId = mode === "full" ? FULL_LISTING_ID : cmd.id;
  const textInputs = mode === "full" ? [] : textInputsOf(cmd.inputs);

  // Mağazanın etkin boyları varsayılan olarak hepsi seçili gelir; istenmeyen kaldırılır.
  const [fields, setFields] = useState<ImageListingFields>({ ...EMPTY, sizeLabels: sizeOptions });
  const [images, setImages] = useState<PickedImage[]>([]);
  const [result, setResult] = useState<ImageListingResult | null>(null);
  const [pending, start] = useTransition();

  const set = <K extends keyof ImageListingFields>(k: K, v: ImageListingFields[K]) => setFields((f) => ({ ...f, [k]: v }));
  const meta = useMemo(() => images.map(({ name, width, height }) => ({ name, width, height })), [images]);
  // React Compiler hesabı önbelleğe alır; elle useMemo gerekmez.
  const prompt = composeImageListingPrompt(runId, fields, meta, profile, cmd.inputs);
  const sizes = useMemo(() => parseSizeList(sizeTextOf(fields), profile), [fields, profile]);
  const usable = visionProviders;

  const finish = (f: "Unpainted" | "Painted", on: boolean) => set("finishes", on ? [...new Set([...fields.finishes, f])] : fields.finishes.filter((x) => x !== f));

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]" data-testid="image-listing">
      <div className="space-y-4">
        <ImagePicker images={images} onChange={setImages} />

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
        <Field label="Sürüm" htmlFor="il-sfw" hint="Hiçbiri seçilmezse tek sürüm sayılır (sürüm ekseni açılmaz).">
          <div className="flex gap-4 pt-2 text-sm" data-testid="image-listing-editions">
            {IMAGE_LISTING_EDITIONS.map((ed) => (
              <label key={ed} className="flex items-center gap-1">
                <input
                  id={ed === "SFW" ? "il-sfw" : `il-${ed.toLowerCase()}`}
                  type="checkbox"
                  checked={(fields.editions ?? []).includes(ed)}
                  onChange={(e) => set("editions", e.target.checked ? [...new Set([...(fields.editions ?? []), ed])] : (fields.editions ?? []).filter((x) => x !== ed))}
                />{" "}
                {ed}
              </label>
            ))}
          </div>
        </Field>
        {sizeOptions.length > 0 && (
          <fieldset className="space-y-2" data-testid="image-listing-size-options">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <legend className="text-xs font-medium uppercase tracking-wide text-muted">
                Boylar ({(fields.sizeLabels ?? []).length}/{sizeOptions.length} seçili)
              </legend>
              <div className="flex gap-3 text-xs">
                <button type="button" className="text-teal hover:underline" onClick={() => set("sizeLabels", sizeOptions)}>
                  Tümünü seç
                </button>
                <button type="button" className="text-teal hover:underline" onClick={() => set("sizeLabels", [])}>
                  Temizle
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1 text-sm sm:grid-cols-3">
              {sizeOptions.map((label) => (
                <label key={label} className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    data-size-option={label}
                    checked={(fields.sizeLabels ?? []).includes(label)}
                    onChange={(e) =>
                      set(
                        "sizeLabels",
                        e.target.checked ? sizeOptions.filter((o) => o === label || (fields.sizeLabels ?? []).includes(o)) : (fields.sizeLabels ?? []).filter((x) => x !== label),
                      )
                    }
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <Field
          label={sizeOptions.length > 0 ? "Listede olmayan boylar" : "Boylar"}
          htmlFor="il-sizes"
          hint={`${sizeOptions.length > 0 ? "" : "Boy listesi boş (Boyutlar & maliyet sayfasından ekleyebilirsiniz). "}Virgülle ayırın, birim yazın: 6 in, 8 in, 30 cm. Birimsiz boy bilinmiyor sayılır.`}
        >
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
        <ModeToggle mode={mode} onChange={setMode} singleLabel={`Kural setinden ${def.commands.length} komuttan birini çalıştırın`} />
        <div className="grid gap-3 md:grid-cols-[1fr_auto] md:items-end">
          {mode === "single" ? (
            <Field label="Komut" htmlFor="image-listing-command">
              <Select id="image-listing-command" value={cmd.id} onChange={(e) => setCommand(e.target.value)}>
                <optgroup label="Görselden ilan">
                  {groups.recommended.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.no} / {c.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Diğer komutlar">
                  {groups.other.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.no} / {c.label}
                    </option>
                  ))}
                </optgroup>
              </Select>
            </Field>
          ) : (
            <p className="text-sm text-muted">YENİ İLAN komutu, tek yanıtta eksiksiz teslim yönergesiyle.</p>
          )}
          <div className="flex flex-wrap gap-2">
            <CopyButton text={prompt.full} label="Tam promptu kopyala" />
            {usable.length > 0 && (
              <Button
                type="button"
                disabled={pending || images.length === 0}
                onClick={() =>
                  start(async () => {
                    setResult(null);
                    setResult(
                      await generateImageListingAction({
                        command: runId,
                        fields,
                        images,
                      }),
                    );
                  })
                }
              >
                {pending ? "Oluşturuluyor…" : mode === "full" ? "AI ile tam ilan oluştur" : "AI ile oluştur"}
              </Button>
            )}
          </div>
        </div>
        {textInputs.length > 0 && (
          <Field
            label="Komut için ek metin"
            htmlFor="il-extra"
            hint={`Bu komut şunları bekler: ${textInputs.join(", ")}. Mevcut ilan, rakip, maliyet veya müşteri isteğini buraya yapıştırın; boşsa bilinmiyor (null) gider.`}
          >
            <Textarea id="il-extra" rows={4} value={fields.extra ?? ""} onChange={(e) => set("extra", e.target.value)} />
          </Field>
        )}
        {usable.length === 0 ? (
          <Notice tone="amber" title="Görsel destekli AI anahtarı yok">
            Promptu kopyalayıp görsellerle birlikte Claude veya Gemini sohbetine yapıştırın. Doğrudan burada üretmek için Ayarlar → Entegrasyonlar&apos;dan Google Gemini (ücretsiz)
            veya Claude anahtarı ekleyin.
          </Notice>
        ) : (
          <p className="text-xs text-muted">
            AI ile oluştur şu sırayla dener: {usable.join(" → ")}. {images.length === 0 && "Önce en az bir görsel ekleyin."}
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
        <p className="text-xs text-muted">Kural seti {def.version}. Görseller prompta dosya adıyla girer; promptu kopyalarsanız görselleri sohbete ayrıca ekleyin.</p>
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
