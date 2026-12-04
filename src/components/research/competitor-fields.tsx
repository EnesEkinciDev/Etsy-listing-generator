import { Field, Input, Select, Textarea } from "@/components/ui";
import { COMPETITOR_SEGMENTS, SEGMENT_LABELS, type Competitor } from "@/lib/domain/research";

export function CompetitorFields({ c }: { c?: Competitor }) {
  return (
    <>
      <Field label="Mağaza adı" htmlFor="c-shop">
        <Input id="c-shop" name="shopName" required defaultValue={c?.shopName} placeholder="RoomBloomArt" />
      </Field>
      <Field label="Mağaza URL" htmlFor="c-url">
        <Input id="c-url" name="shopUrl" type="url" defaultValue={c?.shopUrl ?? ""} placeholder="https://www.etsy.com/shop/…" />
      </Field>
      <Field label="Segment" htmlFor="c-seg">
        <Select id="c-seg" name="segment" defaultValue={c?.segment ?? ""}>
          <option value="">— Belirlenmedi —</option>
          {COMPETITOR_SEGMENTS.map((s) => (
            <option key={s} value={s}>
              {SEGMENT_LABELS[s]}
            </option>
          ))}
        </Select>
      </Field>
      <label className="flex items-center gap-2 self-end pb-2 text-sm">
        <input type="checkbox" name="isBenchmark" defaultChecked={c?.isBenchmark} /> Benchmark mağaza
      </label>
      <div className="md:col-span-2">
        <Field label="Notlar (tasarım aileleri, fiyat/indirim stratejisi, şikâyetler, karşılanmamış ihtiyaçlar)" htmlFor="c-notes">
          <Textarea id="c-notes" name="notes" rows={3} defaultValue={c?.notes ?? ""} />
        </Field>
      </div>
    </>
  );
}
