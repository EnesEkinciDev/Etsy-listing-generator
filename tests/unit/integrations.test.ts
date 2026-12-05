import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { decryptSecret, deriveKey, encryptSecret } = await import("@/lib/secrets/crypto");
const { LocalSecretStore } = await import("@/lib/secrets/store");
const { getField, maskValue, validateFieldValue, INTEGRATIONS } = await import("@/lib/integrations/catalog");

const KEY = deriveKey("test-secret-0123456789abcdef0123456789abcdef");
const CLAUDE = "sk-ant-api03-ABCDEFGHIJKLMNOPQRSTUVWXYZ-1234";

describe("anahtar şifreleme", () => {
  it("şifreler ve aynı anahtar + alan adıyla çözer", () => {
    const ct = encryptSecret(CLAUDE, KEY, "ANTHROPIC_API_KEY");
    expect(ct.startsWith("v1.")).toBe(true);
    expect(ct).not.toContain(CLAUDE);
    expect(decryptSecret(ct, KEY, "ANTHROPIC_API_KEY")).toBe(CLAUDE);
  });
  it("her şifrelemede farklı IV kullanır", () => {
    expect(encryptSecret(CLAUDE, KEY, "A")).not.toBe(encryptSecret(CLAUDE, KEY, "A"));
  });
  it("yanlış anahtar, başka alan adı veya bozulmuş veriyle çözülmez", () => {
    const ct = encryptSecret(CLAUDE, KEY, "ANTHROPIC_API_KEY");
    expect(decryptSecret(ct, deriveKey("another-secret-0123456789abcdef0123456789"), "ANTHROPIC_API_KEY")).toBeNull();
    expect(decryptSecret(ct, KEY, "ETSY_API_KEY")).toBeNull();
    const parts = ct.split(".");
    parts[3] = Buffer.from("bozuk").toString("base64url");
    expect(decryptSecret(parts.join("."), KEY, "ANTHROPIC_API_KEY")).toBeNull();
    expect(decryptSecret("duz-metin", KEY, "ANTHROPIC_API_KEY")).toBeNull();
  });
  it("kısa anahtar malzemesini reddeder", () => {
    expect(() => deriveKey("kisa")).toThrow(/32/);
  });
});

describe("entegrasyon kataloğu", () => {
  it("Claude ve Etsy alanları tanımlı", () => {
    expect(INTEGRATIONS.find((i) => i.key === "anthropic")?.fields.map((f) => f.name)).toEqual(["ANTHROPIC_API_KEY", "ANTHROPIC_MODEL"]);
    expect(INTEGRATIONS.find((i) => i.key === "etsy")?.fields.map((f) => f.name)).toEqual(["ETSY_API_KEY", "ETSY_SHARED_SECRET", "ETSY_SHOP_ID"]);
  });
  it("gizli değerleri maskeler, gizli olmayanı gösterir", () => {
    expect(maskValue(getField("ANTHROPIC_API_KEY")!, CLAUDE)).toBe("••••1234");
    expect(maskValue(getField("ETSY_SHARED_SECRET")!, "short")).toBe("••••••••");
    expect(maskValue(getField("ETSY_SHOP_ID")!, "12345678")).toBe("12345678");
  });
  it("biçimi doğrular", () => {
    expect(validateFieldValue(getField("ANTHROPIC_API_KEY")!, CLAUDE)).toBeNull();
    expect(validateFieldValue(getField("ANTHROPIC_API_KEY")!, "abc")).toMatch(/sk-ant-/);
    expect(validateFieldValue(getField("ETSY_SHOP_ID")!, "12a")).toMatch(/rakam/);
    expect(validateFieldValue(getField("MAKE_WEBHOOK_URL")!, "http://hook.make.com/x")).toMatch(/https/);
    expect(validateFieldValue(getField("MAKE_WEBHOOK_URL")!, "https://hook.eu1.make.com/abc")).toBeNull();
    expect(validateFieldValue(getField("ETSY_API_KEY")!, "a b")).toMatch(/boşluk/);
    expect(validateFieldValue(getField("ETSY_API_KEY")!, "   ")).toMatch(/boş/);
  });
});

describe("LocalSecretStore", () => {
  it("yalnızca şifreli metni 0600 izinli dosyaya yazar, siler", async () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), "vfsec-")), "secrets.json");
    const store = new LocalSecretStore(file);
    expect(await store.list()).toEqual([]);
    const ct = encryptSecret(CLAUDE, KEY, "ANTHROPIC_API_KEY");
    await Promise.all([
      store.set({ name: "ANTHROPIC_API_KEY", ciphertext: ct, hint: "••••1234", updatedAt: "2026-12-04T00:00:00Z", updatedBy: "test" }),
      store.set({ name: "ETSY_SHOP_ID", ciphertext: encryptSecret("123", KEY, "ETSY_SHOP_ID"), hint: "123", updatedAt: "2026-12-04T00:00:00Z", updatedBy: "test" }),
    ]);
    const raw = readFileSync(file, "utf8");
    expect(raw).not.toContain(CLAUDE);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect((await store.list()).map((r) => r.name).sort()).toEqual(["ANTHROPIC_API_KEY", "ETSY_SHOP_ID"]);
    await store.remove("ANTHROPIC_API_KEY");
    expect((await store.list()).map((r) => r.name)).toEqual(["ETSY_SHOP_ID"]);
  });
});
