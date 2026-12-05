"use server";
import { requireAnyModule } from "@/lib/auth/access";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit, getRepository } from "@/lib/data";
import { csvToObjects } from "@/lib/csv";
import type { ActionState } from "./products";

const MAX_CSV_BYTES = 10 * 1024 * 1024;
const bool = z
  .string()
  .transform((v) => v.toLowerCase())
  .refine((v) => ["true", "false", "yes", "no", "1", "0", "evet", "hayır", "hayir"].includes(v), "is_sample true/false olmalı")
  .transform((v) => ["true", "yes", "1", "evet"].includes(v));
const optMoney = z
  .string()
  .optional()
  .transform((v) => (v ?? "").replace(/[$,]/g, ""))
  .transform((v, ctx) => {
    if (v === "") return null;
    const n = Number(v);
    if (!Number.isFinite(n)) {
      ctx.addIssue({ code: "custom", message: `Geçersiz sayı: ${v}` });
      return z.NEVER;
    }
    return n;
  });
const date = z.string().refine((v) => !Number.isNaN(Date.parse(v)), "Geçersiz tarih");

const orderRow = z.object({
  order_id: z.string().min(1, "order_id boş"),
  ordered_at: date,
  is_sample: bool,
  gross_revenue: optMoney.refine((v) => v !== null && v >= 0, "gross_revenue gerekli"),
  contribution_profit: optMoney,
  currency: z.string().default("USD").transform((v) => v || "USD"),
});

const metricRow = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date YYYY-MM-DD olmalı"),
  visits: optMoney,
  ad_spend: optMoney,
  ad_revenue: optMoney,
  active_listings: optMoney,
});

async function readCsv(formData: FormData) {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) throw new Error("CSV dosyası seçin.");
  if (file.size > MAX_CSV_BYTES) throw new Error("CSV 10 MB sınırını aşıyor.");
  return csvToObjects(await file.text());
}

export async function importOrdersAction(_: ActionState, formData: FormData): Promise<ActionState> {
  await requireAnyModule("analytics");
  let rows: Record<string, string>[];
  try {
    rows = await readCsv(formData);
  } catch (e) {
    return { error: (e as Error).message };
  }
  const errors: string[] = [];
  const parsed = rows.flatMap((r, i) => {
    const p = orderRow.safeParse(r);
    if (!p.success) {
      errors.push(`Satır ${i + 2}: ${p.error.issues.map((x) => `${x.path.join(".")} ${x.message}`).join("; ")}`);
      return [];
    }
    return [p.data];
  });
  if (errors.length) return { error: `${errors.length} satır hatalı; hiçbir satır içe aktarılmadı.`, details: errors.slice(0, 10) };
  const repo = await getRepository();
  const res = await repo.insertOrders(
    parsed.map((p) => ({
      externalOrderId: p.order_id,
      orderedAt: new Date(p.ordered_at.length === 10 ? `${p.ordered_at}T12:00:00Z` : p.ordered_at).toISOString(),
      isSample: p.is_sample,
      grossRevenue: p.gross_revenue!,
      netRevenue: null,
      contributionProfit: p.contribution_profit ?? null,
      currency: p.currency,
      origin: "IMPORTED" as const,
    })),
  );
  await audit("import.orders", "orders", null, res);
  revalidatePath("/");
  return { ok: `${res.inserted} sipariş içe aktarıldı, ${res.skipped} tekrar eden atlandı.` };
}

export async function importMetricsAction(_: ActionState, formData: FormData): Promise<ActionState> {
  await requireAnyModule("analytics");
  let rows: Record<string, string>[];
  try {
    rows = await readCsv(formData);
  } catch (e) {
    return { error: (e as Error).message };
  }
  const errors: string[] = [];
  const parsed = rows.flatMap((r, i) => {
    const p = metricRow.safeParse(r);
    if (!p.success) {
      errors.push(`Satır ${i + 2}: ${p.error.issues.map((x) => `${x.path.join(".")} ${x.message}`).join("; ")}`);
      return [];
    }
    return [p.data];
  });
  if (errors.length) return { error: `${errors.length} satır hatalı; hiçbir satır içe aktarılmadı.`, details: errors.slice(0, 10) };
  const repo = await getRepository();
  const n = await repo.upsertDailyMetrics(
    parsed.map((p) => ({ date: p.date, visits: p.visits ?? null, adSpend: p.ad_spend ?? null, adRevenue: p.ad_revenue ?? null, activeListings: p.active_listings ?? null, origin: "IMPORTED" })),
  );
  await audit("import.daily_metrics", "daily_metrics", null, { rows: n });
  revalidatePath("/");
  return { ok: `${n} günlük metrik satırı içe aktarıldı.` };
}
