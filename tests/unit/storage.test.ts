import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { LocalStorage, safeFileName } = await import("@/lib/storage");

describe("LocalStorage", () => {
  it("dosyayı değiştirmeden saklar ve hash'i doğru hesaplar", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "vfs-"));
    const s = new LocalStorage(root);
    const data = Buffer.from("orijinal desen baytları");
    const o = await s.put("p1/v1/original", "Desen Ç.png", data, "image/png");
    expect(o.sha256).toBe(createHash("sha256").update(data).digest("hex"));
    expect(readFileSync(path.join(root, o.storagePath)).equals(data)).toBe(true);
  });
  it("dizin dışına çıkan yolları reddeder", async () => {
    const s = new LocalStorage(mkdtempSync(path.join(tmpdir(), "vfs-")));
    await expect(s.get("../../etc/passwd")).rejects.toThrow(/Geçersiz/);
  });
  it("dosya adlarını güvenli hâle getirir", () => {
    expect(safeFileName("../../evil name?.png")).toBe("evil_name_.png");
  });
});
