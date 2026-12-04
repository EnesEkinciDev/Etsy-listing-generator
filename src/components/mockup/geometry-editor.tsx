"use client";
/**
 * Oda şablonu editörü: dört köşe ile duvar düzlemi, isteğe bağlı duvar
 * poligonu ve mobilya (occlusion) maskeleri. Önizlemede 12 inçlik kalibrasyon
 * ızgarası perspektif ve ölçeği kontrol etmeye yarar.
 */
import { useActionState, useEffect, useMemo, useRef, useState, useTransition, type PointerEvent as RPointerEvent } from "react";
import type { ActionState } from "@/app/actions/products";
import { FormStatus } from "@/components/form-status";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";
import { isConvexQuad, perspectiveReport, type Pt, type Quad } from "@/lib/domain/mockup";
import { ROOM_SOURCE_LABELS, ROOM_SOURCES, type RoomSource } from "@/lib/domain/mockup-records";
import { SCENES } from "@/lib/domain/mockup-scenes";
import { calibrationGrid, loadImage, renderPreview } from "./preview-engine";

type Mode = "corners" | "wall" | "occluder";
const CORNER_LABELS = ["Sol-üst", "Sağ-üst", "Sağ-alt", "Sol-alt"];

export interface GeometryEditorProps {
  roomUrl: string;
  roomW: number;
  roomH: number;
  initial: {
    name: string | null;
    scene: string;
    roomSource: RoomSource;
    wallQuad: Quad | null;
    wallPolygon: Pt[] | null;
    occlusionPolygons: Pt[][];
    wallWidthIn: number | null;
    wallHeightIn: number | null;
    wallDimsApproximate: boolean;
    notes: string | null;
  };
  action: (s: ActionState, f: FormData) => Promise<ActionState>;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

export function GeometryEditor({ roomUrl, roomW, roomH, initial, action }: GeometryEditorProps) {
  const [quad, setQuad] = useState<Pt[]>(initial.wallQuad ?? []);
  const [wallPolygon, setWallPolygon] = useState<Pt[] | null>(initial.wallPolygon);
  const [occluders, setOccluders] = useState<Pt[][]>(initial.occlusionPolygons);
  const [draft, setDraft] = useState<Pt[]>([]);
  const [mode, setMode] = useState<Mode>("corners");
  const [drag, setDrag] = useState<number | null>(null);
  const [wallW, setWallW] = useState(initial.wallWidthIn?.toString() ?? "");
  const [wallH, setWallH] = useState(initial.wallHeightIn?.toString() ?? "");
  const [showPreview, setShowPreview] = useState(true);
  const svgRef = useRef<SVGSVGElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [state, dispatch, pending] = useActionState(action, {});
  const [, startTransition] = useTransition();

  const complete = quad.length === 4;
  const convex = complete && isConvexQuad(quad as Quad);
  const persp = convex ? perspectiveReport(quad as Quad) : null;

  const toRoom = (e: { clientX: number; clientY: number }): Pt => {
    const r = svgRef.current!.getBoundingClientRect();
    return [r1(((e.clientX - r.left) / r.width) * roomW), r1(((e.clientY - r.top) / r.height) * roomH)];
  };

  const onClick = (e: RPointerEvent<SVGSVGElement>) => {
    if (drag !== null) return;
    const p = toRoom(e);
    if (mode === "corners") {
      if (quad.length < 4) setQuad([...quad, p]);
    } else setDraft([...draft, p]);
  };
  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    if (drag === null) return;
    const p = toRoom(e);
    setQuad((q) => q.map((v, i) => (i === drag ? p : v)));
  };

  const closeDraft = () => {
    if (draft.length < 3) return;
    if (mode === "wall") setWallPolygon(draft);
    else setOccluders([...occluders, draft]);
    setDraft([]);
  };

  // Kalibrasyon önizlemesi
  const grid = useMemo(() => (typeof document === "undefined" ? null : calibrationGrid()), []);
  useEffect(() => {
    const w = Number(wallW);
    const h = Number(wallH);
    if (!showPreview || !convex || !grid || !(w > 0) || !(h > 0)) return;
    let cancelled = false;
    loadImage(roomUrl).then((room) => {
      if (cancelled || !canvasRef.current) return;
      const W = 640;
      const H = Math.round((640 * roomH) / roomW);
      const res = renderPreview(
        room,
        grid,
        { wallQuad: quad as Quad, wallPolygon, occlusionPolygons: occluders, wall: { widthIn: w, heightIn: h } },
        { kind: "TILE", repeatWidthIn: 12, repeatHeightIn: 12, repeatType: "STRAIGHT", scale: 1, offsetXIn: 0, offsetYIn: 0 },
        // Önizleme odanın tamamını gösterir (kırpmasız): oran oda oranı
        { width: W, height: H, crop: { centerX: 0.5, centerY: 0.5, zoom: 1 }, lightingIntensity: 0.5 },
      );
      canvasRef.current.width = W;
      canvasRef.current.height = H;
      canvasRef.current.getContext("2d")!.putImageData(res.imageData, 0, 0);
    });
    return () => {
      cancelled = true;
    };
  }, [showPreview, convex, quad, wallPolygon, occluders, wallW, wallH, grid, roomUrl, roomW, roomH]);

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    fd.set("geometry", JSON.stringify(complete ? { wallQuad: quad, wallPolygon, occlusionPolygons: occluders } : null));
    startTransition(() => dispatch(fd));
  };

  const stroke = Math.max(2, roomW / 400);
  const handle = Math.max(8, roomW / 120);
  const pts = (p: Pt[]) => p.map((v) => v.join(",")).join(" ");

  return (
    <div className="grid gap-6 xl:grid-cols-3">
      <div className="space-y-3 xl:col-span-2">
        <div className="flex flex-wrap items-center gap-2 text-sm" role="tablist" aria-label="Düzenleme modu">
          {(
            [
              ["corners", "1 · Duvar köşeleri"],
              ["wall", "2 · Duvar maskesi (isteğe bağlı)"],
              ["occluder", "3 · Mobilya maskeleri"],
            ] as [Mode, string][]
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => {
                setMode(m);
                setDraft([]);
              }}
              className={`rounded-md border px-3 py-1.5 ${mode === m ? "border-teal bg-teal text-white" : "border-line bg-white hover:bg-ivory"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted" data-testid="editor-hint">
          {mode === "corners"
            ? complete
              ? "Köşeleri sürükleyerek ayarlayın. Sıra: sol-üst, sağ-üst, sağ-alt, sol-alt."
              : `Görsele tıklayarak köşe ekleyin: ${CORNER_LABELS[quad.length]}.`
            : mode === "wall"
              ? "Pencere/kapı/tavan kenarı gibi duvarın dörtgen olmadığı durumlarda duvarın görünen alanını noktalarla çizin, sonra “Poligonu kapat”."
              : "Duvarın önündeki her mobilya/obje için noktalarla çizin, sonra “Maskeyi kapat”. Maske içindeki pikseller odada kalır, desenin üstünde görünür."}
        </p>
        <div className="relative overflow-hidden rounded-md border border-line bg-ivory">
          {/* eslint-disable-next-line @next/next/no-img-element -- yetkili API rotasından oda görseli */}
          <img src={roomUrl} alt="Boş oda görseli" className="block w-full select-none" draggable={false} />
          <svg
            ref={svgRef}
            data-testid="wall-editor"
            viewBox={`0 0 ${roomW} ${roomH}`}
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full cursor-crosshair touch-none"
            onPointerUp={(e) => {
              if (drag !== null) setDrag(null);
              else onClick(e);
            }}
            onPointerMove={onMove}
          >
            {wallPolygon && <polygon points={pts(wallPolygon)} fill="rgba(47,93,98,0.18)" stroke="#2f5d62" strokeWidth={stroke} strokeDasharray={`${stroke * 4} ${stroke * 2}`} />}
            {quad.length > 1 && (
              <polyline points={pts(complete ? [...quad, quad[0]] : quad)} fill={complete ? "rgba(201,162,39,0.15)" : "none"} stroke={convex || !complete ? "#c9a227" : "#8b2e3c"} strokeWidth={stroke} />
            )}
            {occluders.map((poly, i) => (
              <polygon key={i} points={pts(poly)} fill="rgba(139,46,60,0.3)" stroke="#8b2e3c" strokeWidth={stroke} />
            ))}
            {draft.length > 0 && <polyline points={pts(draft)} fill="none" stroke="#1f2937" strokeWidth={stroke} strokeDasharray={`${stroke * 3} ${stroke * 2}`} />}
            {draft.map((p, i) => (
              <circle key={`d${i}`} cx={p[0]} cy={p[1]} r={handle * 0.6} fill="#1f2937" />
            ))}
            {quad.map((p, i) => (
              <g key={`c${i}`}>
                <circle
                  cx={p[0]}
                  cy={p[1]}
                  r={handle}
                  fill="#fff"
                  stroke="#c9a227"
                  strokeWidth={stroke}
                  className={mode === "corners" ? "cursor-move" : "pointer-events-none"}
                  data-corner={i}
                  onPointerDown={(e) => {
                    if (mode !== "corners") return;
                    e.stopPropagation();
                    (e.target as Element).setPointerCapture?.(e.pointerId);
                    setDrag(i);
                  }}
                />
                <text x={p[0] + handle * 1.4} y={p[1] - handle} fontSize={handle * 1.6} fill="#1f2937" className="pointer-events-none select-none">
                  {CORNER_LABELS[i]}
                </text>
              </g>
            ))}
          </svg>
        </div>
        <div className="flex flex-wrap gap-2">
          {mode === "corners" && (
            <Button type="button" variant="secondary" className="text-xs" onClick={() => setQuad([])}>
              Köşeleri sıfırla
            </Button>
          )}
          {mode !== "corners" && (
            <>
              <Button type="button" variant="secondary" className="text-xs" onClick={closeDraft} disabled={draft.length < 3}>
                {mode === "wall" ? "Poligonu kapat" : "Maskeyi kapat"} ({draft.length} nokta)
              </Button>
              <Button type="button" variant="ghost" className="text-xs" onClick={() => setDraft(draft.slice(0, -1))} disabled={!draft.length}>
                Son noktayı geri al
              </Button>
            </>
          )}
          {mode === "wall" && wallPolygon && (
            <Button type="button" variant="ghost" className="text-xs text-burgundy" onClick={() => setWallPolygon(null)}>
              Duvar poligonunu kaldır
            </Button>
          )}
        </div>
        {occluders.length > 0 && (
          <ul className="flex flex-wrap gap-2 text-xs">
            {occluders.map((poly, i) => (
              <li key={i} className="flex items-center gap-1 rounded border border-line px-2 py-1">
                Mobilya maskesi {i + 1} · {poly.length} nokta
                <button type="button" className="text-burgundy hover:underline" onClick={() => setOccluders(occluders.filter((_, j) => j !== i))}>
                  sil
                </button>
              </li>
            ))}
          </ul>
        )}
        {persp && (
          <p className={`text-xs ${persp.maxVerticalTiltDeg > 6 || persp.sideRatio > 1.6 ? "text-[#7a5300]" : "text-muted"}`}>
            Perspektif: dikey sapma {persp.maxVerticalTiltDeg}° · yan kenar oranı {persp.sideRatio} · üst/alt oranı {persp.topBottomRatio}
            {(persp.maxVerticalTiltDeg > 6 || persp.sideRatio > 1.6) && " — kontrollü, cepheden açı önerilir."}
          </p>
        )}
        {complete && !convex && <p className="text-xs text-burgundy">Köşeler kendini kesiyor; sırayı kontrol edin (sol-üst, sağ-üst, sağ-alt, sol-alt).</p>}
      </div>

      <div className="space-y-4">
        <form onSubmit={submit} className="grid gap-3">
          <Field label="Şablon adı" htmlFor="t-name">
            <Input id="t-name" name="name" defaultValue={initial.name ?? ""} />
          </Field>
          <Field label="Sahne" htmlFor="t-scene">
            <Select id="t-scene" name="scene" defaultValue={initial.scene}>
              {SCENES.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Oda görselinin kaynağı" htmlFor="t-source" hint="AI odası, gerçek kurulum fotoğrafı olarak sunulamaz.">
            <Select id="t-source" name="roomSource" defaultValue={initial.roomSource}>
              {ROOM_SOURCES.map((s) => (
                <option key={s} value={s}>
                  {ROOM_SOURCE_LABELS[s]}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Duvar genişliği (in)" htmlFor="t-ww">
              <Input id="t-ww" name="wallWidthIn" inputMode="decimal" value={wallW} onChange={(e) => setWallW(e.target.value)} />
            </Field>
            <Field label="Duvar yüksekliği (in)" htmlFor="t-wh">
              <Input id="t-wh" name="wallHeightIn" inputMode="decimal" value={wallH} onChange={(e) => setWallH(e.target.value)} />
            </Field>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="wallDimsApproximate" defaultChecked={initial.wallDimsApproximate} className="mt-1" />
            <span>
              Duvar ölçüsü tahmini <span className="block text-xs text-muted">İşaretliyse bu şablondaki tüm mockup&apos;lar “yaklaşık ölçek” uyarısı taşır.</span>
            </span>
          </label>
          <Field label="Not" htmlFor="t-notes">
            <Textarea id="t-notes" name="notes" rows={2} defaultValue={initial.notes ?? ""} />
          </Field>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={pending || (complete && !convex)}>
              {pending ? "Kaydediliyor…" : "Şablonu kaydet"}
            </Button>
            <FormStatus state={state} />
          </div>
        </form>

        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={showPreview} onChange={(e) => setShowPreview(e.target.checked)} /> Kalibrasyon önizlemesi (12 in ızgara)
          </label>
          {convex && Number(wallW) > 0 && Number(wallH) > 0 ? (
            <canvas ref={canvasRef} className="w-full rounded border border-line" data-testid="calibration-preview" />
          ) : (
            <p className="text-xs text-muted">Önizleme için dört köşeyi ve duvar ölçüsünü girin.</p>
          )}
          <p className="text-xs text-muted">Her kare 12 × 12 in. Kareler duvarda kare görünmüyorsa köşeleri veya duvar ölçüsünü düzeltin.</p>
        </div>
      </div>
    </div>
  );
}
