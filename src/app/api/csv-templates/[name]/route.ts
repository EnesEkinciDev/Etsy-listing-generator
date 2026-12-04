import { getSessionUser } from "@/lib/auth/session";
import { toCsv } from "@/lib/csv";
import { CSV_TEMPLATES, type CsvTemplateName } from "@/lib/research-schemas";

/** Boş CSV şablonu (yalnızca başlık satırı; örnek veri içermez). */
export async function GET(_req: Request, ctx: RouteContext<"/api/csv-templates/[name]">) {
  if (!(await getSessionUser())) return new Response("Unauthorized", { status: 401 });
  const { name } = await ctx.params;
  if (!(name in CSV_TEMPLATES)) return new Response("Not found", { status: 404 });
  const header = CSV_TEMPLATES[name as CsvTemplateName];
  return new Response(toCsv([[...header]]), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="vesper-fern-${name}-template.csv"` },
  });
}
