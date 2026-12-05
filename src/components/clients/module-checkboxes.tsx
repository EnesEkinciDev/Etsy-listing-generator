import { MODULES, type ModuleKey } from "@/lib/domain/access";

/** Modül yetki kutuları. `selected = null` → hepsi işaretli. */
export function ModuleCheckboxes({ selected, idPrefix }: { selected: ModuleKey[] | null; idPrefix: string }) {
  return (
    <fieldset className="md:col-span-full">
      <legend className="mb-1 block text-xs font-medium uppercase tracking-wide text-muted">Erişebileceği modüller</legend>
      <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-4">
        {MODULES.map((m) => (
          <label key={m.key} htmlFor={`${idPrefix}-${m.key}`} className="flex items-center gap-2 text-sm">
            <input id={`${idPrefix}-${m.key}`} type="checkbox" name="modules" value={m.key} defaultChecked={selected === null || selected.includes(m.key)} />
            {m.label}
          </label>
        ))}
      </div>
      <p className="mt-1 text-xs text-muted">Sahip rolü her modülü ve Yönetim alanını görür; seçim yalnızca Düzenleyici ve İzleyici için geçerlidir.</p>
    </fieldset>
  );
}
