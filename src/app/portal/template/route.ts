import { getSessionUser } from "@/lib/auth/session";
import { toCsv } from "@/lib/csv";
import { CLIENT_ORDER_TEMPLATE } from "@/lib/domain/client-orders";

/** Etsy dışı siparişler için boş şablon (yalnızca başlık satırı). */
export async function GET() {
  if (!(await getSessionUser())) return new Response("Unauthorized", { status: 401 });
  return new Response(toCsv([[...CLIENT_ORDER_TEMPLATE]]), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="siparis-sablonu.csv"' },
  });
}
