"use client";
import { useState } from "react";
import { CopyButton } from "@/components/design/copy-button";
import { Field, Notice, Select } from "@/components/ui";
import type { ComposedWallpaperPrompt } from "@/lib/domain/wallpaper-playbook";

/**
 * Duvar kâğıdı kural seti komutları: ana talimat + seçilen prompt (yer tutucular ürün
 * verisiyle dolu) + ürün kartı. Kopyalanıp Gemini veya Claude'a yapıştırılır; hiçbir şey kaydedilmez.
 */
export function WallpaperCommandPanel({ prompts }: { prompts: ComposedWallpaperPrompt[] }) {
  const [id, setId] = useState<string>(prompts.find((p) => p.id === "listing")?.id ?? prompts[0]?.id ?? "");
  const p = prompts.find((x) => x.id === id) ?? prompts[0];
  if (!p) return null;
  return (
    <div className="space-y-3 p-5" data-testid="wallpaper-commands">
      <div className="grid gap-3 md:grid-cols-[1fr_auto] md:items-end">
        <Field label="Prompt" htmlFor="wallpaper-command">
          <Select id="wallpaper-command" value={p.id} onChange={(e) => setId(e.target.value)}>
            {prompts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.no} / {c.label}
              </option>
            ))}
          </Select>
        </Field>
        <div className="flex gap-2">
          <CopyButton text={p.full} label="Ana talimat + prompt" />
          <CopyButton text={p.user} label="Yalnız prompt + ürün kartı" />
        </div>
      </div>
      {p.unfilled.length > 0 && (
        <Notice title="Doldurulacak yer tutucular">
          Panelde karşılığı olmayan alanlar köşeli parantezle kaldı: {p.unfilled.map((u) => `[${u}]`).join(", ")}. Kopyaladıktan sonra elle doldurun.
        </Notice>
      )}
      <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-md bg-ivory p-3 font-mono text-xs">{p.user}</pre>
      <details className="text-sm">
        <summary className="cursor-pointer text-teal">Ana talimat (sistem mesajı)</summary>
        <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-md bg-ivory p-3 font-mono text-xs">{p.system}</pre>
      </details>
    </div>
  );
}

