import "server-only";
import { requireIntegration } from "@/lib/integrations";
import { SHOPIFY_DOMAIN_RE } from "@/lib/integrations/catalog";
import type { shopifyProductInput } from "@/lib/domain/channels";

/**
 * Shopify Admin GraphQL istemcisi. Mağaza kendi Dev Dashboard uygulamasının client ID/secret'ıyla
 * bağlanır (client credentials); token 24 saatliktir, saklanmaz, her işlemde yeniden alınır.
 */
export const SHOPIFY_API_VERSION = "2026-10";
const TIMEOUT_MS = 25_000;

export interface ShopifyCredentials {
  domain: string;
  clientId: string;
  clientSecret: string;
}

export class ShopifyError extends Error {}

export async function shopifyCredentials(): Promise<{ ok: true; creds: ShopifyCredentials } | { ok: false; message: string }> {
  const r = await requireIntegration("shopify");
  if (!r.ok) return { ok: false, message: r.message };
  return { ok: true, creds: { domain: r.values.SHOPIFY_STORE_DOMAIN, clientId: r.values.SHOPIFY_CLIENT_ID, clientSecret: r.values.SHOPIFY_CLIENT_SECRET } };
}

async function post(url: string, init: { headers: Record<string, string>; body: string }) {
  let res: Response;
  try {
    // Yönlendirme izlenmez: anahtar yalnızca doğrulanmış myshopify.com adresine gider.
    res = await fetch(url, { method: "POST", ...init, redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  } catch {
    throw new ShopifyError("Shopify'a ulaşılamadı veya yanıt gecikti. Mağaza adresini kontrol edip yeniden deneyin.");
  }
  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  return { status: res.status, json };
}

async function accessToken(c: ShopifyCredentials): Promise<{ token: string; scopes: string[] }> {
  if (!SHOPIFY_DOMAIN_RE.test(c.domain)) throw new ShopifyError("Shopify mağaza adresi magaza.myshopify.com biçiminde olmalı.");
  const { status, json } = await post(`https://${c.domain}/admin/oauth/access_token`, {
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: c.clientId, client_secret: c.clientSecret }).toString(),
  });
  const token = json?.access_token;
  if (status !== 200 || typeof token !== "string") {
    if (json?.error === "shop_not_permitted") throw new ShopifyError("Bu uygulama ile mağaza aynı Shopify hesabında değil. Uygulamayı mağazanın kendi Dev Dashboard'unda oluşturun.");
    throw new ShopifyError(`Shopify anahtarları kabul edilmedi (HTTP ${status}). Client ID, client secret ve uygulamanın mağazaya kurulu olduğunu kontrol edin.`);
  }
  return { token, scopes: String(json?.scope ?? "").split(",").map((s) => s.trim()).filter(Boolean) };
}

async function graphql<T>(c: ShopifyCredentials, token: string, query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const { status, json } = await post(`https://${c.domain}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`, {
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
    body: JSON.stringify({ query, variables }),
  });
  const errors = json?.errors;
  if (status !== 200 || errors || !json?.data) {
    const msg = Array.isArray(errors) ? errors.map((e: { message?: string }) => e.message ?? "").filter(Boolean).join("; ") : "";
    throw new ShopifyError(`Shopify isteği reddetti (HTTP ${status})${msg ? `: ${msg.slice(0, 300)}` : "."}`);
  }
  return json.data as T;
}

const needWrite = (scopes: string[]) => {
  if (!scopes.includes("write_products")) throw new ShopifyError("Shopify uygulamasında write_products izni yok. İzni ekleyip uygulamanın yeni sürümünü mağazada onaylayın.");
};

export async function testShopify(c: ShopifyCredentials): Promise<{ name: string; currency: string }> {
  const { token, scopes } = await accessToken(c);
  needWrite(scopes);
  const d = await graphql<{ shop: { name: string; currencyCode: string } }>(c, token, `query { shop { name currencyCode } }`);
  return { name: d.shop.name, currency: d.shop.currencyCode };
}

const PRODUCT_SET = `mutation CraftspireProductSet($identifier: ProductSetIdentifiers, $input: ProductSetInput!) {
  productSet(synchronous: true, identifier: $identifier, input: $input) {
    product { id status }
    userErrors { field message }
  }
}`;

export async function sendProduct(c: ShopifyCredentials, payload: ReturnType<typeof shopifyProductInput>): Promise<{ id: string; status: string; adminUrl: string }> {
  const { token, scopes } = await accessToken(c);
  needWrite(scopes);
  // Fiyatlarımız USD; başka para birimli mağazada aynı sayı yanlış fiyat olur.
  const { shop } = await graphql<{ shop: { currencyCode: string } }>(c, token, `query { shop { currencyCode } }`);
  if (shop.currencyCode !== "USD") throw new ShopifyError(`Shopify mağazasının para birimi ${shop.currencyCode}; fiyatlar USD olduğu için gönderilmedi.`);
  const d = await graphql<{ productSet: { product: { id: string; status: string } | null; userErrors: { field: string[] | null; message: string }[] } }>(c, token, PRODUCT_SET, payload);
  const { product, userErrors } = d.productSet;
  if (userErrors.length || !product) throw new ShopifyError(`Shopify ürünü kabul etmedi: ${userErrors.map((e) => e.message).join("; ").slice(0, 400) || "neden belirtilmedi"}`);
  return { id: product.id, status: product.status, adminUrl: `https://${c.domain}/admin/products/${product.id.split("/").pop()}` };
}
