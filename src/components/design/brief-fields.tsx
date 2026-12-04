import { Field, Input, Select, Textarea } from "@/components/ui";
import { isMuralType } from "@/lib/domain/prompt-engine";
import { PATTERN_DENSITIES, type ProductBrief } from "@/lib/domain/research";
import { REPEAT_TYPE_LABELS, REPEAT_TYPES } from "@/lib/domain/types";

const DENSITY_LABELS = { SPARSE: "Seyrek", MEDIUM: "Orta", DENSE: "Yoğun" } as const;

export function BriefFields({ b }: { b: ProductBrief }) {
  const mural = isMuralType(b.productType);
  const special = ["HALF_WALL", "TWO_SECTION", "BORDER_INTEGRATED"].includes(b.productType);
  const join = (xs: string[]) => xs.join(", ");
  return (
    <>
      <Field label="Design name" htmlFor="b-name">
        <Input id="b-name" name="designName" required defaultValue={b.designName} />
      </Field>
      <Field label="Collection" htmlFor="b-col">
        <Input id="b-col" name="collection" defaultValue={b.collection ?? ""} placeholder="Botanical Collection" />
      </Field>
      <Field label="Primary keyword" htmlFor="b-pk">
        <Input id="b-pk" name="primaryKeyword" defaultValue={b.primaryKeyword ?? ""} />
      </Field>
      <Field label="Target room" htmlFor="b-room">
        <Input id="b-room" name="targetRoom" defaultValue={b.targetRoom ?? ""} placeholder="bedroom" />
      </Field>
      <div className="md:col-span-2">
        <Field label="Commercial objective" htmlFor="b-obj">
          <Input id="b-obj" name="commercialObjective" defaultValue={b.commercialObjective ?? ""} placeholder="Premium moody floral for buyers who want a dramatic accent wall" />
        </Field>
      </div>
      <Field label="Design style" htmlFor="b-style">
        <Input id="b-style" name="designStyle" defaultValue={b.designStyle ?? ""} placeholder="dark English country botanical" />
      </Field>
      <Field label="Motifs (virgülle)" htmlFor="b-motifs" hint="Motif şekillerini somut yazın: 'open garden roses with ruffled petals'.">
        <Input id="b-motifs" name="motifs" defaultValue={join(b.motifs)} required />
      </Field>
      <div className="md:col-span-2">
        <Field label="Color palette (ad #HEX, virgülle)" htmlFor="b-pal" hint="Prompt yalnızca bu renk kodlarını kullanır.">
          <Input
            id="b-pal"
            name="palette"
            defaultValue={b.palette.map((c) => (c.name ? `${c.name} ${c.hex}` : c.hex)).join(", ")}
            placeholder="Ink Black #1E1D1B, Antique Gold #B08D57, Dusty Rose #C9A3A0"
          />
        </Field>
      </div>
      <div className="md:col-span-2">
        <Field label="Composition" htmlFor="b-comp">
          <Textarea id="b-comp" name="composition" rows={2} defaultValue={b.composition ?? ""} placeholder="Trailing diagonal vines with clustered blooms, leaves filling the gaps" />
        </Field>
      </div>
      <Field label="Pattern density" htmlFor="b-dens">
        <Select id="b-dens" name="patternDensity" defaultValue={b.patternDensity ?? ""}>
          <option value="">—</option>
          {PATTERN_DENSITIES.map((d) => (
            <option key={d} value={d}>
              {DENSITY_LABELS[d]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Physical scale" htmlFor="b-scale" hint="Ör. main bloom about 9 in wide">
        <Input id="b-scale" name="physicalScale" defaultValue={b.physicalScale ?? ""} />
      </Field>
      <Field label="Drawing technique" htmlFor="b-tech">
        <Input id="b-tech" name="drawingTechnique" defaultValue={b.drawingTechnique ?? ""} placeholder="gouache-style painting with visible soft brush texture" />
      </Field>
      <Field label="Background" htmlFor="b-bg">
        <Input id="b-bg" name="background" defaultValue={b.background ?? ""} placeholder="solid ink black #1E1D1B" />
      </Field>
      {mural ? (
        <>
          <Field label="Mural duvar genişliği (in)" htmlFor="b-mw">
            <Input id="b-mw" name="muralWidthIn" inputMode="decimal" defaultValue={b.muralWidthIn ?? ""} />
          </Field>
          <Field label="Mural duvar yüksekliği (in)" htmlFor="b-mh">
            <Input id="b-mh" name="muralHeightIn" inputMode="decimal" defaultValue={b.muralHeightIn ?? ""} />
          </Field>
        </>
      ) : (
        <>
          <Field label="Repeat type" htmlFor="b-rt">
            <Select id="b-rt" name="repeatType" defaultValue={b.repeatType ?? ""}>
              <option value="">— (straight varsayılır)</option>
              {REPEAT_TYPES.filter((r) => r !== "NONE").map((r) => (
                <option key={r} value={r}>
                  {REPEAT_TYPE_LABELS[r]}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Repeat W (in)" htmlFor="b-rw">
              <Input id="b-rw" name="repeatWidthIn" inputMode="decimal" defaultValue={b.repeatWidthIn ?? ""} placeholder="28" />
            </Field>
            <Field label="Repeat H (in)" htmlFor="b-rh">
              <Input id="b-rh" name="repeatHeightIn" inputMode="decimal" defaultValue={b.repeatHeightIn ?? ""} placeholder="42" />
            </Field>
          </div>
        </>
      )}
      {special && (
        <>
          <Field label="Üst bölüm %" htmlFor="b-up" hint="Ürüne özel; tüm ürünlere zorunlu değil (ör. 55).">
            <Input id="b-up" name="upperSectionPct" inputMode="decimal" defaultValue={b.upperSectionPct ?? ""} />
          </Field>
          <Field label="Ayraç çizgisi" htmlFor="b-div">
            <Input id="b-div" name="dividerDescription" defaultValue={b.dividerDescription ?? ""} placeholder="a single thin antique gold line" />
          </Field>
        </>
      )}
      <Field label="Differentiation points (virgülle)" htmlFor="b-diff">
        <Input id="b-diff" name="differentiationPoints" defaultValue={join(b.differentiationPoints)} />
      </Field>
      <Field label="Production requirements" htmlFor="b-prod">
        <Input id="b-prod" name="productionRequirements" defaultValue={b.productionRequirements ?? ""} />
      </Field>
      <div className="md:col-span-2">
        <Field label="Ek negative prompt (virgülle)" htmlFor="b-neg" hint="Temel yasaklar (oda, mobilya, yazı, filigran…) zaten otomatik eklenir.">
          <Input id="b-neg" name="negativePrompt" defaultValue={b.negativePrompt ?? ""} />
        </Field>
      </div>
    </>
  );
}
