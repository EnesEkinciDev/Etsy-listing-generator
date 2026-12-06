import { MODULES, PERMISSIONS, type ModuleKey, type PermissionKey } from "@/lib/domain/access";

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

/** Özel yetki kutuları (ör. fiyat yönetimi). Modüllerden ayrıdır: “tüm modüller” bunları vermez. */
export function PermissionCheckboxes({ selected, idPrefix }: { selected: PermissionKey[]; idPrefix: string }) {
  return (
    <fieldset className="md:col-span-full">
      <legend className="mb-1 block text-xs font-medium uppercase tracking-wide text-muted">Özel yetkiler</legend>
      <div className="space-y-2">
        {PERMISSIONS.map((p) => (
          <label key={p.key} htmlFor={`${idPrefix}-${p.key}`} className="flex items-start gap-2 text-sm">
            <input id={`${idPrefix}-${p.key}`} type="checkbox" name="permissions" value={p.key} defaultChecked={selected.includes(p.key)} className="mt-1" />
            <span>
              <span className="font-medium">{p.label}</span>
              <span className="block text-xs text-muted">{p.description}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="mt-1 text-xs text-muted">Sahip bu yetkilere her zaman sahiptir. İzleyici rolü yazamadığı için özel yetki alamaz; yalnızca Düzenleyici için geçerlidir.</p>
    </fieldset>
  );
}
