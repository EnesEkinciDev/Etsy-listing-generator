"use client";
import { useMemo, useState } from "react";
import { CopyButton } from "@/components/design/copy-button";
import { Badge, Field, Select } from "@/components/ui";
import { composeFigureCommandPrompt, playbookVersion, type FigurePlaybookProfile } from "@/lib/domain/figure-playbook";

/**
 * Kural seti komutları: komut seç → sistem mesajı + yalnız o komut + bu ürünün
 * kayıtlı verisi tek metin olur; Claude'a yapıştırılır. Hiçbir şey kaydedilmez
 * veya yayımlanmaz.
 */
export function FigureCommandPanel({ profile, inputs }: { profile: FigurePlaybookProfile; inputs: Record<string, unknown> }) {
  const commands = playbookVersion(profile.version).commands;
  const [id, setId] = useState<string>("listing");
  const prompt = useMemo(() => composeFigureCommandPrompt(id, { inputs }, profile), [id, inputs, profile]);
  const cmd = commands.find((c) => c.id === id) ?? commands[0];
  return (
    <div className="space-y-3 p-5" data-testid="figure-commands">
      <div className="grid gap-3 md:grid-cols-[1fr_auto] md:items-end">
        <Field label="Komut" htmlFor="figure-command">
          <Select id="figure-command" value={id} onChange={(e) => setId(e.target.value)}>
            {commands.map((c) => (
              <option key={c.id} value={c.id}>
                {c.no} / {c.label}
              </option>
            ))}
          </Select>
        </Field>
        <div className="flex gap-2">
          <CopyButton text={prompt.full} label="Tam promptu kopyala" />
          <CopyButton text={prompt.user} label="Yalnız komut + veri" />
        </div>
      </div>
      <p className="text-xs text-muted">
        Girdiler:{" "}
        {cmd.inputs.map((i) => (
          <Badge key={i} className="mr-1">
            {i}
          </Badge>
        ))}
        Görsel ve kanıt alanları boş gelir; görselleri Claude&apos;a ayrıca ekleyin. Çıktı yalnız taslaktır; panel Etsy&apos;de yayın yapmaz.
      </p>
      <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-md bg-ivory p-3 font-mono text-xs">{prompt.user}</pre>
      <details className="text-sm">
        <summary className="cursor-pointer text-teal">Sistem mesajı ({profile.version})</summary>
        <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-md bg-ivory p-3 font-mono text-xs">{prompt.system}</pre>
      </details>
    </div>
  );
}
