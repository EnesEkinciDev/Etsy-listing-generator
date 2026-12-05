"use server";
import { requireAnyModule } from "@/lib/auth/access";
import { revalidatePath } from "next/cache";
import { audit, getRepository } from "@/lib/data";
import { generateDemoData } from "@/lib/data/demo";

export async function seedDemoAction() {
  await requireAnyModule("dashboard", "settings");
  const repo = await getRepository();
  const { orders, metrics } = generateDemoData(new Date());
  const r = await repo.insertOrders(orders);
  await repo.upsertDailyMetrics(metrics);
  await audit("demo.seed", "demo", null, { orders: r.inserted, days: metrics.length });
  revalidatePath("/");
}

export async function clearDemoAction() {
  await requireAnyModule("dashboard", "settings");
  const repo = await getRepository();
  const n = await repo.clearDemoData();
  await audit("demo.clear", "demo", null, { removed: n });
  revalidatePath("/");
}
