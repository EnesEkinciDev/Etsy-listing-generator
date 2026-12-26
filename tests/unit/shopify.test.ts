import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/integrations", () => ({ requireIntegration: vi.fn() }));
const { sendProduct, testShopify } = await import("@/lib/integrations/shopify");
const { getField, validateFieldValue } = await import("@/lib/integrations/catalog");

const creds = { domain: "demo.myshopify.com", clientId: "id", clientSecret: "gizli-deger" };
const payload = { identifier: { handle: "x" }, input: { title: "X" } } as never;

/** Sırayla verilen yanıtları döndürür, çağrıları kaydeder. */
function mockFetch(...replies: { status?: number; body: unknown }[]) {
  const f = vi.fn(async (...args: [string, RequestInit]) => {
    void args;
    const r = replies.shift()!;
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
  });
  vi.stubGlobal("fetch", f);
  return f;
}
const token = { body: { access_token: "tok", scope: "read_products,write_products", expires_in: 86399 } };
afterEach(() => vi.unstubAllGlobals());

describe("Shopify istemcisi", () => {
  it("token alır, para birimini denetler, ürünü gönderir", async () => {
    const f = mockFetch(token, { body: { data: { shop: { currencyCode: "USD" } } } }, { body: { data: { productSet: { product: { id: "gid://shopify/Product/42", status: "DRAFT" }, userErrors: [] } } } });
    expect(await sendProduct(creds, payload)).toEqual({ id: "gid://shopify/Product/42", status: "DRAFT", adminUrl: "https://demo.myshopify.com/admin/products/42" });
    expect(f.mock.calls.every(([url, init]) => url.startsWith("https://demo.myshopify.com/admin/") && init.redirect === "error")).toBe(true);
    expect(String(f.mock.calls[0][1].body)).toContain("grant_type=client_credentials");
    expect(JSON.parse(String(f.mock.calls[2][1].body)).variables).toEqual(payload);
  });
  it("USD olmayan mağazaya ürün göndermez", async () => {
    const f = mockFetch(token, { body: { data: { shop: { currencyCode: "TRY" } } } });
    await expect(sendProduct(creds, payload)).rejects.toThrow(/TRY/);
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("izin, hesap, anahtar ve ürün hataları açık mesaj verir; gizli değer sızmaz", async () => {
    mockFetch({ body: { access_token: "tok", scope: "read_products" } });
    await expect(testShopify(creds)).rejects.toThrow(/write_products/);
    mockFetch({ status: 400, body: { error: "shop_not_permitted" } });
    await expect(testShopify(creds)).rejects.toThrow(/aynı Shopify hesabında değil/);
    mockFetch({ status: 401, body: {} });
    const e = await testShopify(creds).catch((x: Error) => x);
    expect(String(e)).toMatch(/kabul edilmedi/);
    expect(String(e)).not.toContain("gizli-deger");
    mockFetch(token, { body: { data: { shop: { currencyCode: "USD" } } } }, { body: { data: { productSet: { product: null, userErrors: [{ field: null, message: "Title is too long" }] } } } });
    await expect(sendProduct(creds, payload)).rejects.toThrow(/Title is too long/);
  });
  it("anahtarı yalnızca myshopify.com adresine gönderir", async () => {
    const f = mockFetch();
    await expect(testShopify({ ...creds, domain: "evil.com/x.myshopify.com" })).rejects.toThrow(/myshopify.com/);
    expect(f).not.toHaveBeenCalled();
    expect(validateFieldValue(getField("SHOPIFY_STORE_DOMAIN")!, "https://demo.com")).not.toBeNull();
    expect(validateFieldValue(getField("SHOPIFY_STORE_DOMAIN")!, "demo.myshopify.com")).toBeNull();
  });
});
