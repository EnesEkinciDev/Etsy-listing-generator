"use client";

/**
 * Mağaza listesinden çoklu seçim (boylar, ölçüler, malzemeler): onay kutuları,
 * Tümünü seç / Temizle. Seçim, listedeki sırayı korur.
 */
export function OptionChecklist({
  title,
  options,
  selected,
  onChange,
  testId,
  dataAttr = "data-option",
  note,
}: {
  title: string;
  options: { label: string; badge?: string }[];
  selected: string[];
  onChange: (next: string[]) => void;
  testId?: string;
  dataAttr?: string;
  note?: string;
}) {
  const all = options.map((o) => o.label);
  return (
    <fieldset className="space-y-2" data-testid={testId}>
      <legend className="sr-only">{title}</legend>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-muted">
          {title} ({selected.length}/{options.length} seçili)
        </p>
        <div className="flex gap-3 text-xs">
          <button type="button" className="text-teal hover:underline" onClick={() => onChange(all)}>
            Tümünü seç
          </button>
          <button type="button" className="text-teal hover:underline" onClick={() => onChange([])}>
            Temizle
          </button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-1 text-sm sm:grid-cols-3">
        {options.map(({ label, badge }) => (
          <label key={label} className="flex items-center gap-1">
            <input
              type="checkbox"
              {...{ [dataAttr]: label }}
              checked={selected.includes(label)}
              onChange={(e) => onChange(e.target.checked ? all.filter((o) => o === label || selected.includes(o)) : selected.filter((x) => x !== label))}
            />
            <span>
              {label}
              {badge && <span className="ml-1 text-[11px] text-muted">({badge})</span>}
            </span>
          </label>
        ))}
      </div>
      {note && <p className="text-xs text-muted">{note}</p>}
    </fieldset>
  );
}
