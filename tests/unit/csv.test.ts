import { describe, expect, it } from "vitest";
import { csvToObjects, parseCsv, toCsv } from "@/lib/csv";

describe("CSV", () => {
  it("tırnaklı alanları ve satır sonlarını ayrıştırır", () => {
    expect(parseCsv('a,b\r\n"x, y","he said ""hi"""\n')).toEqual([["a", "b"], ["x, y", 'he said "hi"']]);
  });
  it("başlıkları normalize eder", () => {
    expect(csvToObjects("Order ID,Sale Date\n1,2026-12-01")).toEqual([{ order_id: "1", sale_date: "2026-12-01" }]);
  });
  it("formül enjeksiyonunu etkisizleştirir", () => {
    expect(toCsv([["=HYPERLINK(1)", "ok"]])).toBe("'=HYPERLINK(1),ok\r\n");
  });
});
