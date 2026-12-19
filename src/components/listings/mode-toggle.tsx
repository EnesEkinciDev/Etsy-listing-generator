"use client";

/** Görselden ilan: varsayılan tam ilan (tek istek) veya kural setinden tek komut. */
export function ModeToggle({ mode, onChange, singleLabel }: { mode: "full" | "single"; onChange: (m: "full" | "single") => void; singleLabel: string }) {
  const btn = (m: "full" | "single", label: string, hint: string) => (
    <button
      type="button"
      onClick={() => onChange(m)}
      aria-pressed={mode === m}
      className={`flex-1 rounded-md border px-3 py-2 text-left text-sm ${mode === m ? "border-teal bg-teal/10 font-medium" : "border-line hover:bg-ivory"}`}
    >
      {label}
      <span className="block text-xs font-normal text-muted">{hint}</span>
    </button>
  );
  return (
    <div className="flex gap-2" data-testid="listing-mode">
      {btn("full", "Tam ilan (tek seferde)", "Başlık, açıklama, 13 etiket, seçenekler, alt text: tek istek")}
      {btn("single", "Tek komut", singleLabel)}
    </div>
  );
}
