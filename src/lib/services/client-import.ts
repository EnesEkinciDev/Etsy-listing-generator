import "server-only";
import { parseCsv } from "@/lib/csv";
import { normalizeHeader, parseClientOrderRows, type ParseResult } from "@/lib/domain/client-orders";
import { isXlsx, readXlsxFirstSheet } from "@/lib/xlsx";

export const MAX_ORDER_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_ORDER_ROWS = 5000;

/** Yüklenen CSV veya Excel (.xlsx) dosyasını sipariş satırlarına çevirir. */
export async function parseOrderFile(file: unknown): Promise<ParseResult> {
  if (!(file instanceof File) || file.size === 0) return { source: null, rows: [], errors: ["Bir CSV veya Excel (.xlsx) dosyası seçin."] };
  if (file.size > MAX_ORDER_FILE_BYTES) return { source: null, rows: [], errors: ["Dosya 10 MB sınırını aşıyor."] };
  const bytes = new Uint8Array(await file.arrayBuffer());
  let table: string[][];
  try {
    if (isXlsx(bytes)) table = readXlsxFirstSheet(bytes);
    else if (/\.xls$/i.test(file.name)) return { source: null, rows: [], errors: ["Eski .xls biçimi desteklenmiyor. Excel'de “Farklı kaydet → .xlsx” ya da CSV seçin."] };
    else table = parseCsv(new TextDecoder("utf-8").decode(bytes));
  } catch (e) {
    return { source: null, rows: [], errors: [(e as Error).message] };
  }
  const [header, ...body] = table;
  if (!header) return { source: null, rows: [], errors: ["Dosya boş."] };
  if (body.length > MAX_ORDER_ROWS) return { source: null, rows: [], errors: [`En fazla ${MAX_ORDER_ROWS} satır yüklenebilir; dosyayı aylara bölün.`] };
  const keys = header.map(normalizeHeader);
  const objects = body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])));
  return parseClientOrderRows(objects, header);
}
