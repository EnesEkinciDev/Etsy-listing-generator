/**
 * Form ve CSV alanları için ortak zod yardımcıları.
 * Boş değer her zaman `null` olur — asla 0 ile doldurulmaz.
 */
import { z } from "zod";
import { splitList } from "@/lib/domain/research";

const clean = (v: unknown) => (typeof v === "string" ? v.trim() : v);
const isEmpty = (v: unknown) => v === undefined || v === null || (typeof v === "string" && v.trim() === "");

export const optText = (max = 500) =>
  z.preprocess((v) => (isEmpty(v) ? null : clean(v)), z.string().max(max, `En fazla ${max} karakter.`).nullable());

export const reqText = (label: string, max = 500) =>
  z.preprocess(clean, z.string({ error: `${label} gerekli.` }).min(1, `${label} gerekli.`).max(max, `${label} en fazla ${max} karakter.`));

/** Sayı; "$1,234.50" ve "%12" gibi biçimleri kabul eder. */
export const optNumber = (opts: { min?: number; max?: number; int?: boolean; label?: string } = {}) =>
  z.preprocess(
    (v) => {
      if (isEmpty(v)) return null;
      if (typeof v === "number") return v;
      const n = Number(String(v).replace(/[$,%\s]/g, ""));
      return Number.isFinite(n) ? n : NaN;
    },
    z
      .number({ error: `${opts.label ?? "Değer"} sayı olmalı.` })
      .refine((n) => !Number.isNaN(n), `${opts.label ?? "Değer"} sayı olmalı.`)
      .refine((n) => opts.min === undefined || n >= opts.min, `${opts.label ?? "Değer"} en az ${opts.min} olmalı.`)
      .refine((n) => opts.max === undefined || n <= opts.max, `${opts.label ?? "Değer"} en fazla ${opts.max} olmalı.`)
      .refine((n) => !opts.int || Number.isInteger(n), `${opts.label ?? "Değer"} tam sayı olmalı.`)
      .nullable(),
  );

/** 0–1 güven; 0–100 girilirse yüzde kabul edilip 0–1'e çevrilir. */
export const optConfidence = z.preprocess(
  (v) => {
    if (isEmpty(v)) return null;
    const n = Number(String(v).replace(/[%\s]/g, ""));
    if (!Number.isFinite(n)) return NaN;
    return n > 1 ? n / 100 : n;
  },
  z
    .number({ error: "Güven sayı olmalı." })
    .refine((n) => !Number.isNaN(n) && n >= 0 && n <= 1, "Güven 0–1 (veya %0–100) aralığında olmalı.")
    .nullable(),
);

const TRUE = ["true", "yes", "1", "evet", "on", "y", "tahmin", "estimate", "estimated"];
const FALSE = ["false", "no", "0", "hayır", "hayir", "n", "gerçek", "gercek", "actual", "off"];

export const reqBool = (label: string) =>
  z.preprocess(
    (v) => {
      if (typeof v === "boolean") return v;
      const s = String(v ?? "").trim().toLowerCase();
      if (TRUE.includes(s)) return true;
      if (FALSE.includes(s)) return false;
      return undefined;
    },
    z.boolean({ error: `${label}: true/false (evet/hayır) olmalı.` }),
  );

export const optBool = z.preprocess((v) => {
  if (isEmpty(v)) return null;
  const s = String(v).trim().toLowerCase();
  if (TRUE.includes(s)) return true;
  if (FALSE.includes(s)) return false;
  return "invalid";
}, z.boolean({ error: "true/false (evet/hayır) olmalı." }).nullable());

/** Checkbox: işaretliyse "on". */
export const checkbox = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());

/** ISO tarih/zaman. Boşsa `fallbackNow` true ise şimdiki zaman. */
export const isoDate = (label: string, fallbackNow = false) =>
  z.preprocess(
    (v) => (isEmpty(v) ? (fallbackNow ? new Date().toISOString() : undefined) : clean(v)),
    z
      .string({ error: `${label} gerekli.` })
      .refine((s) => !Number.isNaN(Date.parse(s)), `${label} geçerli bir tarih olmalı (YYYY-MM-DD).`)
      .transform((s) => new Date(s).toISOString()),
  );

export const optDate = z.preprocess(
  (v) => (isEmpty(v) ? null : clean(v)),
  z
    .string()
    .refine((s) => /^\d{4}-\d{2}-\d{2}/.test(s) && !Number.isNaN(Date.parse(s)), "Tarih YYYY-MM-DD olmalı.")
    .transform((s) => s.slice(0, 10))
    .nullable(),
);

export const optUrl = z.preprocess(
  (v) => (isEmpty(v) ? null : clean(v)),
  z
    .string()
    .url("Geçerli bir URL girin (https://…).")
    .refine((u) => /^https?:\/\//i.test(u), "Yalnızca http(s) bağlantıları.")
    .max(1000)
    .nullable(),
);

/** Virgül / noktalı virgül / satır ile ayrılmış liste. */
export const list = (maxItems = 50) =>
  z.preprocess((v) => (Array.isArray(v) ? v : splitList(typeof v === "string" ? v : "")), z.array(z.string().max(200)).max(maxItems));

export const enumOrNull = <T extends readonly [string, ...string[]]>(values: T, label: string) =>
  z.preprocess(
    (v) => (isEmpty(v) ? null : String(v).trim().toUpperCase().replace(/[\s-]+/g, "_")),
    z.enum(values, { error: `${label}: ${values.join(", ")} olmalı.` }).nullable(),
  );

export function formObject(fd: FormData) {
  const out: Record<string, string | string[]> = {};
  for (const [k, v] of fd.entries()) {
    if (typeof v !== "string") continue;
    const prev = out[k];
    if (prev === undefined) out[k] = v;
    else out[k] = Array.isArray(prev) ? [...prev, v] : [prev, v];
  }
  return out;
}

export function zodFieldErrors(err: z.ZodError) {
  const out: Record<string, string> = {};
  for (const i of err.issues) out[String(i.path[0] ?? "form")] ??= i.message;
  return out;
}

export function firstIssue(err: z.ZodError) {
  const i = err.issues[0];
  return i.path.length ? `${String(i.path[0])}: ${i.message}` : i.message;
}
