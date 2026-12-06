"use client";
/**
 * Mockup kompozisyon editörü: şablon + kaynak desen seçimi, ölçek, offset,
 * ışık, kırpma; canlı önizleme, önce/sonra ve kaynak karşılaştırması. Son
 * render sunucuda tam çözünürlükte yapılır (renderMockupAction).
 */
import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { ActionState } from "@/app/actions/products";
import { FormStatus } from "@/components/form-status";
import { Badge, Button, Field, Input, Select } from "@/components/ui";
import { panelLines, panelsNeeded, type PatternMapping, type PixelImage, type Pt, type Quad } from "@/lib/domain/mockup";
import { MOCKUP_FORMATS, MOCKUP_ROLE_LABELS, MOCKUP_ROLES, sceneLabel, type MockupFormat, type MockupRole } from "@/lib/domain/mockup-scenes";
import type { RepeatType } from "@/lib/domain/types";
import { imageToPixels, loadImage, renderPreview, type PreviewResult } from "./preview-engine";

export interface ComposeTemplate {
  id: string;
  label: string;
  scene: string;
  roomUrl: string;
  aiRoom: boolean;
  wallQuad: Quad | null;
  wallPolygon: Pt[] | null;
  occlusionPolygons: Pt[][];
  wallWidthIn: number | null;
  wallHeightIn: number | null;
  wallDimsApproximate: boolean;
}

export interface ComposeAsset {
  id: string;
  label: string;
  previewUrl: string;
  sourceUrl: string;
  sha256: string;
}

export interface ComposeEditorProps {
  mural: boolean;
  repeat: { widthIn: number; heightIn: number; type: RepeatType | null; productSpecific: boolean };
  panelWidthIn: number | null;
  templates: ComposeTemplate[];
  assets: ComposeAsset[];
  muralSizes: { id: string; label: string; widthIn: number; heightIn: number; verified: boolean }[];
  action: (s: ActionState, f: FormData) => Promise<ActionState>;
}

type View = "result" | "compare" | "source";

const num = (v: string, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};

export function ComposeEditor({ mural, repeat, panelWidthIn, templates, assets, muralSizes, action }: ComposeEditorProps) {
  const usable = templates.filter((t) => t.wallQuad && t.wallWidthIn && t.wallHeightIn);
  const [templateId, setTemplateId] = useState(usable[0]?.id ?? "");
  const [assetId, setAssetId] = useState(assets[0]?.id ?? "");
  const [role, setRole] = useState<MockupRole>("HERO");
  const [format, setFormat] = useState<MockupFormat>("LANDSCAPE_4_3");
  const [scale, setScale] = useState("1");
  const [offX, setOffX] = useState("0");
  const [offY, setOffY] = useState("0");
  const [light, setLight] = useState("0.5");
  const [cropX, setCropX] = useState<number | null>(null);
  const [cropY, setCropY] = useState<number | null>(null);
  const [zoom, setZoom] = useState("1");
  const [muralSizeId, setMuralSizeId] = useState<string>("");
  const [panels, setPanels] = useState(false);
  const [view, setView] = useState<View>("result");
  const [split, setSplit] = useState(50);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [pattern, setPattern] = useState<PixelImage | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const beforeRef = useRef<HTMLCanvasElement>(null);
  const [state, dispatch, pending] = useActionState(action, {});
  const [, startTransition] = useTransition();

  const template = usable.find((t) => t.id === templateId) ?? null;
  const asset = assets.find((a) => a.id === assetId) ?? null;
  const muralSize = muralSizes.find((s) => s.id === muralSizeId) ?? null;
  const fmt = MOCKUP_FORMATS[format];
  const PW = 800;
  const PH = Math.round((PW * fmt.height) / fmt.width);

  const mapping: PatternMapping = useMemo(
    () =>
      mural
        ? { kind: "MURAL", muralWidthIn: muralSize?.widthIn ?? null, muralHeightIn: muralSize?.heightIn ?? null, scale: num(scale, 1), offsetXIn: num(offX, 0), offsetYIn: num(offY, 0) }
        : { kind: "TILE", repeatWidthIn: repeat.widthIn, repeatHeightIn: repeat.heightIn, repeatType: repeat.type === "NONE" ? "STRAIGHT" : repeat.type, scale: num(scale, 1), offsetXIn: num(offX, 0), offsetYIn: num(offY, 0) },
    [mural, muralSize, scale, offX, offY, repeat],
  );

  useEffect(() => {
    if (!asset) return;
    let cancelled = false;
    loadImage(asset.previewUrl)
      .then((img) => !cancelled && setPattern(imageToPixels(img)))
      .catch((e: Error) => setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [asset]);

  useEffect(() => {
    if (!template || !pattern || !template.wallQuad) return;
    let cancelled = false;
    loadImage(template.roomUrl)
      .then((room) => {
        if (cancelled) return;
        try {
          const res = renderPreview(
            room,
            pattern,
            { wallQuad: template.wallQuad!, wallPolygon: template.wallPolygon, occlusionPolygons: template.occlusionPolygons, wall: { widthIn: template.wallWidthIn!, heightIn: template.wallHeightIn! } },
            mapping,
            { width: PW, height: PH, crop: { centerX: cropX, centerY: cropY, zoom: num(zoom, 1) }, lightingIntensity: num(light, 0.5) },
          );
          setPreview(res);
          setError(null);
        } catch (e) {
          setPreview(null);
          setError((e as Error).message);
        }
      })
      .catch((e: Error) => setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [template, pattern, mapping, cropX, cropY, zoom, light, PW, PH]);

  useEffect(() => {
    if (!preview || !canvasRef.current) return;
    const c = canvasRef.current;
    c.width = PW;
    c.height = PH;
    const ctx = c.getContext("2d")!;
    ctx.putImageData(preview.imageData, 0, 0);
    if (panels && template && panelWidthIn) {
      // Panel birleşim çizgileri yalnızca önizlemede; export'a girmez
      ctx.strokeStyle = "rgba(201,162,39,0.95)";
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 1.5;
      for (const [a, b] of panelLines(preview.outQuad, { widthIn: template.wallWidthIn!, heightIn: template.wallHeightIn! }, panelWidthIn)) {
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
      }
    }
    if (beforeRef.current) {
      beforeRef.current.width = PW;
      beforeRef.current.height = PH;
      beforeRef.current.getContext("2d")!.putImageData(preview.roomOnly, 0, 0);
    }
  }, [preview, panels, panelWidthIn, template, PW, PH, view]);

  const approximate = Boolean(template?.wallDimsApproximate) || num(scale, 1) !== 1 || !repeat.productSpecific || (mural && !muralSize) || Boolean(muralSize && !muralSize.verified);

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData();
    fd.set(
      "params",
      JSON.stringify({
        templateId,
        assetId,
        role,
        format,
        scale: num(scale, 1),
        offsetXIn: num(offX, 0),
        offsetYIn: num(offY, 0),
        lightingIntensity: num(light, 0.5),
        crop: { centerX: cropX, centerY: cropY, zoom: num(zoom, 1) },
        muralSizeId: muralSizeId || null,
      }),
    );
    startTransition(() => dispatch(fd));
  };

  if (!usable.length)
    return <p className="text-sm text-muted">Köşeleri ve duvar ölçüsü tanımlı bir oda şablonu yok. Önce Mockup stüdyosu&apos;dan boş oda yükleyip duvarı tanımlayın.</p>;
  if (!assets.length) return <p className="text-sm text-muted">Bu ürünün kaynak desen dosyası yok. Tasarım stüdyosu&apos;dan ORIGINAL dosya yükleyin.</p>;

  return (
    <div className="grid gap-6 xl:grid-cols-3">
      <div className="space-y-3 xl:col-span-2">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {(
            [
              ["result", "Önizleme"],
              ["compare", "Önce / sonra"],
              ["source", "Kaynak karşılaştırma"],
            ] as [View, string][]
          ).map(([v, label]) => (
            <button key={v} type="button" onClick={() => setView(v)} className={`rounded-md border px-3 py-1.5 ${view === v ? "border-teal bg-teal text-white" : "border-line bg-white hover:bg-ivory"}`}>
              {label}
            </button>
          ))}
          {approximate && <Badge tone="amber">Yaklaşık ölçek</Badge>}
          {template?.aiRoom && <Badge>AI oda görseli</Badge>}
        </div>
        {error && <p className="text-sm text-burgundy">{error}</p>}
        <div className={view === "source" ? "grid gap-3 md:grid-cols-2" : ""}>
          <div className="relative overflow-hidden rounded-md border border-line bg-ivory" style={{ aspectRatio: `${fmt.width} / ${fmt.height}` }}>
            <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" data-testid="mockup-preview" />
            {view === "compare" && (
              <>
                <canvas ref={beforeRef} className="absolute inset-0 h-full w-full" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }} />
                <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow" style={{ left: `${split}%` }} />
              </>
            )}
            {preview && preview.uncoveredWallRatio > 0.005 && (
              <p className="absolute bottom-2 left-2 rounded bg-white/90 px-2 py-1 text-xs text-burgundy">Mural duvarı kaplamıyor; eksik alan üretilmez.</p>
            )}
          </div>
          {view === "source" && asset && (
            <figure className="space-y-1">
              {/* eslint-disable-next-line @next/next/no-img-element -- yetkili rotadan kaynak desen önizlemesi */}
              <img src={asset.previewUrl} alt="Kaynak desen" className="w-full rounded border border-line" />
              <figcaption className="font-mono text-xs text-muted">Kaynak · SHA-256 {asset.sha256.slice(0, 16)}…</figcaption>
            </figure>
          )}
        </div>
        {view === "compare" && (
          <label className="flex items-center gap-3 text-xs text-muted">
            Önce
            <input type="range" min={0} max={100} value={split} onChange={(e) => setSplit(Number(e.target.value))} className="flex-1" aria-label="Önce/sonra ayırıcı" />
            Sonra
          </label>
        )}
        <p className="text-xs text-muted">
          Önizleme 800 px genişlikte, export ile aynı algoritmayla tarayıcıda hesaplanır. Desen yeniden çizilmez; yalnızca orijinal dosyadan örneklenir. Işık/gölge ayrı katmandır.
        </p>
      </div>

      <form onSubmit={submit} className="grid content-start gap-3">
        <Field label="Oda şablonu" htmlFor="m-template">
          <Select id="m-template" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
            {usable.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label} · {sceneLabel(t.scene)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Kaynak desen" htmlFor="m-asset">
          <Select id="m-asset" value={assetId} onChange={(e) => setAssetId(e.target.value)}>
            {assets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Rol" htmlFor="m-role">
            <Select id="m-role" value={role} onChange={(e) => setRole(e.target.value as MockupRole)}>
              {MOCKUP_ROLES.map((r) => (
                <option key={r} value={r}>
                  {MOCKUP_ROLE_LABELS[r]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Format" htmlFor="m-format">
            <Select id="m-format" value={format} onChange={(e) => setFormat(e.target.value as MockupFormat)}>
              {Object.entries(MOCKUP_FORMATS).map(([k, f]) => (
                <option key={k} value={k}>
                  {f.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {mural ? (
          <Field label="Mural ölçüsü" htmlFor="m-size" hint="Görsel oranı ölçüyle uyuşmalı; esnetme yapılmaz. Seçilmezse duvarı kaplayan kırpma (yaklaşık ölçek).">
            <Select id="m-size" value={muralSizeId} onChange={(e) => setMuralSizeId(e.target.value)}>
              <option value="">— Ölçü seçilmedi —</option>
              {muralSizes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label} ({s.widthIn} × {s.heightIn} in){s.verified ? "" : " · doğrulanmadı"}
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <p className="rounded-md border border-line bg-ivory p-2 text-xs">
            Tekrar: {repeat.widthIn} × {repeat.heightIn} in · {repeat.type ?? "STRAIGHT"}
            {!repeat.productSpecific && <span className="block text-[#7a5300]">Ürüne özel tekrar ölçüsü yok — doğrulanmamış çalışma hedefi kullanılıyor.</span>}
            {template?.wallWidthIn && panelWidthIn ? (
              <span className="block text-muted">
                Duvar {template.wallWidthIn} in → {panelsNeeded(template.wallWidthIn, panelWidthIn)} panel ({panelWidthIn} in çalışma genişliği)
              </span>
            ) : null}
          </p>
        )}
        <div className="grid grid-cols-3 gap-3">
          <Field label="Ölçek" htmlFor="m-scale" hint="1 = fiziksel">
            <Input id="m-scale" inputMode="decimal" value={scale} onChange={(e) => setScale(e.target.value)} />
          </Field>
          <Field label="Offset X (in)" htmlFor="m-ox">
            <Input id="m-ox" inputMode="decimal" value={offX} onChange={(e) => setOffX(e.target.value)} />
          </Field>
          <Field label="Offset Y (in)" htmlFor="m-oy">
            <Input id="m-oy" inputMode="decimal" value={offY} onChange={(e) => setOffY(e.target.value)} />
          </Field>
        </div>
        <Field label={`Işık yoğunluğu: ${Math.round(num(light, 0.5) * 100)}%`} htmlFor="m-light">
          <input id="m-light" type="range" min={0} max={1} step={0.05} value={light} onChange={(e) => setLight(e.target.value)} className="w-full" />
        </Field>
        <fieldset className="grid gap-2 rounded-md border border-line p-3">
          <legend className="px-1 text-xs font-medium uppercase tracking-wide text-muted">Kırpma ({format === "SQUARE_1_1" ? "1:1" : format === "PORTRAIT_2_3" ? "2:3" : "4:3"})</legend>
          <label className="flex items-center gap-2 text-xs">
            Yatay
            <input type="range" min={0} max={1} step={0.01} value={cropX ?? 0.5} onChange={(e) => setCropX(Number(e.target.value))} className="flex-1" aria-label="Kırpma yatay merkez" />
          </label>
          <label className="flex items-center gap-2 text-xs">
            Dikey
            <input type="range" min={0} max={1} step={0.01} value={cropY ?? 0.5} onChange={(e) => setCropY(Number(e.target.value))} className="flex-1" aria-label="Kırpma dikey merkez" />
          </label>
          <label className="flex items-center gap-2 text-xs">
            Yakınlık
            <input type="range" min={1} max={3} step={0.05} value={zoom} onChange={(e) => setZoom(e.target.value)} className="flex-1" aria-label="Yakınlaştırma" />
          </label>
          <button
            type="button"
            className="justify-self-start text-xs text-teal hover:underline"
            onClick={() => {
              setCropX(null);
              setCropY(null);
              setZoom("1");
            }}
          >
            Duvara ortala
          </button>
        </fieldset>
        {!mural && panelWidthIn && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={panels} onChange={(e) => setPanels(e.target.checked)} /> Panel çizgilerini göster (yalnızca önizleme)
          </label>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={pending || !preview}>
            {pending ? "Oluşturuluyor…" : `Mockup oluştur (${fmt.width}×${fmt.height})`}
          </Button>
          <FormStatus state={state} />
        </div>
      </form>
    </div>
  );
}
