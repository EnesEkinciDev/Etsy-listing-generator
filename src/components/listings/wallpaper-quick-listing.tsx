"use client";
import { useMemo, useState, useTransition } from "react";
import { generateQuickWallpaperListingAction, type QuickWallpaperResult } from "@/app/actions/wallpaper-quick-listing";
import { CopyButton } from "@/components/design/copy-button";
import { ImagePicker, type PickedImage } from "@/components/listings/image-picker";
import { ModeToggle } from "@/components/listings/mode-toggle";
import { OptionChecklist } from "@/components/listings/option-checklist";
import { Button, Field, Input, Notice, Select, Textarea } from "@/components/ui";
import { SIZE_KIND_LABELS, type SizeKind } from "@/lib/domain/types";
import { wallpaperPlaybook } from "@/lib/domain/wallpaper-playbook";
import {
  composeQuickWallpaperPrompt,
  sizesForKind,
  EMPTY_QUICK_WALLPAPER,
  groupedWallpaperCommands,
  quickWallpaperFacts,
  WALLPAPER_FULL_LISTING_ID,
  type QuickWallpaperCatalog,
  type QuickWallpaperFields,
} from "@/lib/domain/wallpaper-quick-listing";

const num = (v: string) => {
  const n = Number(v.replace(",", "."));
  return v.trim() && Number.isFinite(n) && n > 0 ? n : null;
};

/**
 * Görselden duvar kâğıdı ilanı: ürün kartı açmadan görsel + isteğe bağlı kısa bilgi → Vesper Fern
 * kural seti ilan promptu. Prompt her zaman kopyalanabilir; görsel destekli AI anahtarı varsa
 * AI görselleri inceleyip taslağı burada üretir.
 * Kayıt ve yayın yok.
 */
export function WallpaperQuickListingStudio({
  version,
  visionProviders,
  catalog = { sizes: [], materials: [] },
}: {
  version: string;
  visionProviders: string[];
  catalog?: QuickWallpaperCatalog;
}) {
  const def = wallpaperPlaybook(version);
  const groups = useMemo(() => groupedWallpaperCommands(def.version), [def.version]);
  const commands = useMemo(() => [...groups.recommended, ...groups.other], [groups.recommended, groups.other]);
  const [mode, setMode] = useState<"full" | "single">("full");
  const [command, setCommand] = useState<string>(commands.find((c) => c.id === "listing")?.id ?? commands[0]?.id ?? "listing");
  // Mağazanın etkin ölçü ve malzemeleri varsayılan olarak hepsi seçili gelir; istenmeyen kaldırılır.
  const [fields, setFields] = useState<QuickWallpaperFields>({
    ...EMPTY_QUICK_WALLPAPER,
    sizeLabels: catalog.sizes.map((s) => s.label),
    materialLabels: catalog.materials.map((m) => m.label),
  });
  const [images, setImages] = useState<PickedImage[]>([]);
  const [repeat, setRepeat] = useState({ w: "", h: "" });
  const [result, setResult] = useState<QuickWallpaperResult | null>(null);
  const [pending, start] = useTransition();

  const visibleSizes = sizesForKind(catalog.sizes, fields.kind);
  const set = <K extends keyof QuickWallpaperFields>(k: K, v: QuickWallpaperFields[K]) => setFields((f) => ({ ...f, [k]: v }));
  const meta = useMemo(() => images.map(({ name, width, height }) => ({ name, width, height })), [images]);
  const runId = mode === "full" ? WALLPAPER_FULL_LISTING_ID : command;
  const hasListing = commands.some((c) => c.id === "listing");
  const prompt =
    def.systemMessage && (mode === "full" ? hasListing : commands.some((c) => c.id === command))
      ? composeQuickWallpaperPrompt(runId, quickWallpaperFacts(fields, meta, catalog), def.version)
      : null;
  const usable = visionProviders;

  if (!prompt) {
    return (
      <Notice title="Seçili kural seti prompt içermiyor">
        Bu mağazada önceki düzen (vf-legacy) seçili. Görselden ilan için AI talimatları sayfasından vf-gemini-1.0 kural setini seçin.
      </Notice>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]" data-testid="wallpaper-quick-listing">
      <div className="space-y-4">
        <ImagePicker images={images} onChange={setImages} label="Desen veya mockup görselleri" />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Ürün / desen adı" htmlFor="wq-name">
            <Input id="wq-name" value={fields.name ?? ""} onChange={(e) => set("name", e.target.value)} placeholder="ör. Midnight Fern" />
          </Field>
          <Field label="Tür" htmlFor="wq-kind">
            <Select id="wq-kind" value={fields.kind ?? ""} onChange={(e) => set("kind", (e.target.value || null) as QuickWallpaperFields["kind"])}>
              <option value="">Bilinmiyor</option>
              <option value="SEAMLESS">Seamless (tekrarlı desen)</option>
              <option value="MURAL">Mural (tek parça panoramik)</option>
            </Select>
          </Field>
          <Field label="Ana anahtar kelime" htmlFor="wq-keyword">
            <Input id="wq-keyword" value={fields.primaryKeyword ?? ""} onChange={(e) => set("primaryKeyword", e.target.value)} placeholder="ör. dark botanical wallpaper" />
          </Field>
          <Field label="Stil / tema" htmlFor="wq-style">
            <Input id="wq-style" value={fields.style ?? ""} onChange={(e) => set("style", e.target.value)} placeholder="ör. moody vintage botanical" />
          </Field>
          <Field label="Hedef oda" htmlFor="wq-room">
            <Input id="wq-room" value={fields.targetRoom ?? ""} onChange={(e) => set("targetRoom", e.target.value)} placeholder="ör. powder room" />
          </Field>
          <Field label="Arka plan" htmlFor="wq-bg">
            <Input id="wq-bg" value={fields.background ?? ""} onChange={(e) => set("background", e.target.value)} placeholder="ör. deep charcoal" />
          </Field>
          <Field label="Motifler" htmlFor="wq-motifs" hint="Virgülle ayırın.">
            <Input id="wq-motifs" value={fields.motifs ?? ""} onChange={(e) => set("motifs", e.target.value)} placeholder="fern, moth, peony" />
          </Field>
          <Field label="Renkler" htmlFor="wq-palette" hint="Virgülle ayırın.">
            <Input id="wq-palette" value={fields.palette ?? ""} onChange={(e) => set("palette", e.target.value)} placeholder="forest green, ivory, brass" />
          </Field>
          {fields.kind !== "MURAL" && (
            <>
              <Field label="Tekrar eni (inç)" htmlFor="wq-rw">
                <Input
                  id="wq-rw"
                  inputMode="decimal"
                  value={repeat.w}
                  onChange={(e) => {
                    setRepeat((r) => ({ ...r, w: e.target.value }));
                    set("repeatWidthIn", num(e.target.value));
                  }}
                />
              </Field>
              <Field label="Tekrar boyu (inç)" htmlFor="wq-rh">
                <Input
                  id="wq-rh"
                  inputMode="decimal"
                  value={repeat.h}
                  onChange={(e) => {
                    setRepeat((r) => ({ ...r, h: e.target.value }));
                    set("repeatHeightIn", num(e.target.value));
                  }}
                />
              </Field>
            </>
          )}
        </div>
        {visibleSizes.length > 0 && (
          <OptionChecklist
            title={fields.kind === "MURAL" ? "Ölçüler (mural + numune)" : fields.kind === "SEAMLESS" ? "Ölçüler (panel, rulo, numune)" : "Ölçüler"}
            options={visibleSizes.map((x) => ({
              label: x.label,
              badge: [SIZE_KIND_LABELS[x.kind as SizeKind] ?? x.kind, x.verified ? null : "bekleyen"].filter(Boolean).join(" · "),
            }))}
            selected={(fields.sizeLabels ?? []).filter((l) => visibleSizes.some((x) => x.label === l))}
            onChange={(v) => set("sizeLabels", [...(fields.sizeLabels ?? []).filter((l) => !visibleSizes.some((x) => x.label === l)), ...v])}
            testId="wallpaper-size-options"
            dataAttr="data-wq-size"
            note={fields.kind ? undefined : "Türü seçince yalnız uyan ölçüler kalır (seamless: panel, rulo, numune · mural: mural, numune)."}
          />
        )}
        <Field
          label={visibleSizes.length > 0 ? "Listede olmayan ölçüler" : "Ölçüler"}
          htmlFor="wq-sizes"
          hint={`${visibleSizes.length > 0 ? "" : "Ölçü listesi boş (Baskı kataloğundan ekleyebilirsiniz). "}Virgülle ayırın: 24 in x 108 in, 8.5 x 11 sample. Doğrulanmamış (bekleyen) olarak gider.`}
        >
          <Input id="wq-sizes" value={fields.sizes ?? ""} onChange={(e) => set("sizes", e.target.value)} />
        </Field>
        {catalog.materials.length > 0 && (
          <OptionChecklist
            title="Malzemeler"
            options={catalog.materials.map((x) => ({ label: x.label, badge: x.verified ? undefined : "bekleyen" }))}
            selected={fields.materialLabels ?? []}
            onChange={(v) => set("materialLabels", v)}
            testId="wallpaper-material-options"
            dataAttr="data-wq-material"
            note="Doğrulanmamış (bekleyen) kayıtlar ilana iddia olarak girmez; AI bunları kontrol listesine yazar."
          />
        )}
        <Field
          label={catalog.materials.length > 0 ? "Listede olmayan malzemeler" : "Malzemeler"}
          htmlFor="wq-materials"
          hint="Virgülle ayırın: Peel and stick, Traditional pre-pasted."
        >
          <Input id="wq-materials" value={fields.materials ?? ""} onChange={(e) => set("materials", e.target.value)} />
        </Field>
        <Field
          label="Notlar / prompt için ek bilgi"
          htmlFor="wq-notes"
          hint="Köşeli parantezli yer tutucuların karşılığını (ör. gözlenen birleşim sorunu, duvar ölçüsü) buraya da yazabilirsiniz. Bilmediğinizi boş bırakın."
        >
          <Textarea id="wq-notes" rows={3} value={fields.notes ?? ""} onChange={(e) => set("notes", e.target.value)} />
        </Field>
        <details className="rounded-md border border-line p-3 text-sm">
          <summary className="cursor-pointer text-teal">Var olan ilan (etiket düzenleme veya denetim için, isteğe bağlı)</summary>
          <div className="mt-3 space-y-3">
            <Field label="Başlık" htmlFor="wq-title">
              <Input id="wq-title" value={fields.currentTitle ?? ""} onChange={(e) => set("currentTitle", e.target.value)} />
            </Field>
            <Field label="Etiketler" htmlFor="wq-tags" hint="Virgülle ayırın.">
              <Input id="wq-tags" value={fields.currentTags ?? ""} onChange={(e) => set("currentTags", e.target.value)} />
            </Field>
            <Field label="Açıklama" htmlFor="wq-desc">
              <Textarea id="wq-desc" rows={4} value={fields.currentDescription ?? ""} onChange={(e) => set("currentDescription", e.target.value)} />
            </Field>
          </div>
        </details>
      </div>

      <div className="space-y-3">
        <ModeToggle mode={mode} onChange={setMode} singleLabel={`Kural setinden ${commands.length} prompttan birini çalıştırın`} />
        <div className="grid gap-3 md:grid-cols-[1fr_auto] md:items-end">
          {mode === "single" ? (
            <Field label="Prompt" htmlFor="wallpaper-quick-command">
              <Select id="wallpaper-quick-command" value={command} onChange={(e) => setCommand(e.target.value)}>
                <optgroup label="İlan">
                  {groups.recommended.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.no} / {c.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Diğer promptlar (tasarım, mockup, araştırma)">
                  {groups.other.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.no} / {c.label}
                    </option>
                  ))}
                </optgroup>
              </Select>
            </Field>
          ) : (
            <p className="text-sm text-muted">20 İLAN promptu, son kontrol özeti ve tek yanıtta eksiksiz teslim yönergesiyle.</p>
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
                      await generateQuickWallpaperListingAction({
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
        {usable.length === 0 ? (
          <Notice tone="amber" title="Görsel destekli AI anahtarı yok">
            Promptu kopyalayıp görsellerle birlikte Gemini veya Claude sohbetine yapıştırın. Doğrudan burada üretmek için Ayarlar → Entegrasyonlar&apos;dan Google Gemini (ücretsiz)
            veya Claude anahtarı ekleyin.
          </Notice>
        ) : (
          <p className="text-xs text-muted">
            AI ile oluştur şu sırayla dener: {usable.join(" → ")}. {images.length === 0 && "Önce en az bir görsel ekleyin."}
          </p>
        )}
        {prompt.unfilled.length > 0 && (
          <p className="text-xs text-muted">Boş kalan yer tutucular: {prompt.unfilled.map((u) => `[${u}]`).join(", ")}. Formda doldurun veya kopyaladıktan sonra elle yazın.</p>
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
          <div className="space-y-2 rounded-md border border-line p-3" data-testid="wallpaper-quick-result">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium">
                Taslak · {result.provider} ({result.model})
              </p>
              <CopyButton text={result.text} label="Taslağı kopyala" />
            </div>
            <p className="text-xs text-muted">Kaydedilmedi ve yayımlanmadı. Etsy&apos;ye yüklemeden önce ölçü, malzeme ve iddiaları kontrol edin.</p>
            {result.skipped.length > 0 && <p className="text-xs text-muted">Atlanan: {result.skipped.join(" · ")}</p>}
            <pre className="max-h-[32rem] overflow-auto whitespace-pre-wrap rounded-md bg-ivory p-3 font-mono text-xs">{result.text}</pre>
          </div>
        )}
        <p className="text-xs text-muted">Kural seti {def.version}. Görseller prompta dosya adıyla girer; promptu kopyalarsanız görselleri sohbete ayrıca ekleyin.</p>
        <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-md bg-ivory p-3 font-mono text-xs" data-testid="wallpaper-quick-prompt">
          {prompt.user}
        </pre>
        <details className="text-sm">
          <summary className="cursor-pointer text-teal">Ana talimat ({def.version})</summary>
          <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-md bg-ivory p-3 font-mono text-xs">{prompt.system}</pre>
        </details>
      </div>
    </div>
  );
}
