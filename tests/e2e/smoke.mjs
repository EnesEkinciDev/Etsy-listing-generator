/**
 * Uçtan uca duman testi (Playwright). Çalışan bir sunucuya karşı koşar:
 *   BASE_URL=http://localhost:3100 LOCAL_ADMIN_PASSWORD=... DATA_DIR=... node tests/e2e/smoke.mjs
 * Kontroller: giriş, ürün oluşturma, varyasyon, artwork yükleme (hash korunur),
 * fiyat hesaplama, CSV içe aktarma, demo verisi ayrımı, gizli anahtar sızıntısı.
 */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import sharp from "sharp";

// Playwright proje bağımlılığı değil; global kurulumdan (NODE_PATH) çözülür: npm i -g playwright && npx playwright install chromium
const { chromium } = createRequire(import.meta.url)("playwright");

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const PASSWORD = process.env.LOCAL_ADMIN_PASSWORD;
const DATA_DIR = process.env.DATA_DIR;
const SHOTS = process.env.SCREENSHOT_DIR;
const SECRET = process.env.ANTHROPIC_API_KEY;
if (!PASSWORD || !DATA_DIR) throw new Error("LOCAL_ADMIN_PASSWORD ve DATA_DIR gerekli");

const results = [];
const check = (name, ok, info = "") => {
  results.push({ name, ok, info });
  console.log(`${ok ? "✓" : "✗"} ${name}${info ? ` — ${info}` : ""}`);
};
const sha = (b) => createHash("sha256").update(b).digest("hex");
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(path.join(d, f)).isDirectory() ? walk(path.join(d, f)) : [path.join(d, f)]));

const tmp = path.join(DATA_DIR, "..", "fixtures");
mkdirSync(tmp, { recursive: true });
// 2:3 oranlı test deseni (28×42 in @ 50 DPI = 1400×2100)
const pngPath = path.join(tmp, "pattern.png");
const png = await sharp({ create: { width: 1400, height: 2100, channels: 3, background: { r: 47, g: 93, b: 98 } } })
  .composite([{ input: Buffer.from('<svg width="200" height="200"><circle cx="100" cy="100" r="80" fill="#b08d57"/></svg>'), tile: true }])
  .png()
  .toBuffer();
writeFileSync(pngPath, png);
const pngHash = sha(png);
const ordersCsv = path.join(tmp, "orders.csv");
const today = new Date().toISOString().slice(0, 10);
writeFileSync(ordersCsv, `order_id,ordered_at,is_sample,gross_revenue,contribution_profit,currency\nE2E-1,${today},false,180,60,USD\nE2E-2,${today},true,8,,USD\n`);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const shot = async (name) => SHOTS && page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });

try {
  await page.goto(`${BASE}/products`);
  check("Oturumsuz erişim /login'e yönlenir", page.url().endsWith("/login"));
  await shot("01-login");

  await page.fill("#password", "wrong-password-xx");
  await page.click("button[type=submit]");
  await page.getByText("Şifre hatalı.").waitFor();
  check("Hatalı şifre reddedilir", true);

  await page.fill("#password", PASSWORD);
  await page.click("button[type=submit]");
  await page.waitForURL(`${BASE}/`);
  check("Giriş başarılı", true);
  await page.getByText("Henüz gerçek sipariş verisi yok").waitFor();
  check("Boş dashboard sıfır uydurmaz (boş durum gösterilir)", (await page.getByText("Veri yok").count()) > 0);
  await shot("02-dashboard-empty");

  // Ürün oluştur
  await page.goto(`${BASE}/products/new`);
  await page.fill("#name", "Midnight Hellebore");
  await page.selectOption("#repeatType", "HALF_DROP");
  await page.fill("#repeatWidthIn", "28");
  await page.fill("#repeatHeightIn", "42");
  await page.fill("#primaryKeyword", "dark botanical wallpaper");
  await page.click("button[type=submit]");
  await page.waitForURL(/\/products\/[0-9a-f-]{36}$/);
  const productUrl = page.url();
  check("Ürün oluşturulur ve SKU atanır", (await page.getByText("VF-0001").count()) > 0);
  await shot("03-product-overview");

  // Mural + half-drop engeli
  await page.goto(`${BASE}/products/new`);
  await page.fill("#name", "Misty Forest Mural");
  await page.selectOption("#productType", "WALLPAPER_MURAL");
  check("Mural için tekrar tipi devre dışı", await page.isDisabled("#repeatType"));
  await page.click("button[type=submit]");
  await page.waitForURL(/\/products\/[0-9a-f-]{36}$/);

  // Varyasyon ekle (maliyet eksik → MISSING_COST, ikinci varyasyon negatif kâr)
  await page.goto(`${productUrl}?tab=variants`);
  await page.selectOption("#sizeId", { label: "Numune · Numune 28 × 13 in" });
  await page.fill("#productionCost", "12");
  await page.fill("#shippingCost", "4");
  await page.fill("#price", "10");
  await page.click("form:has(#materialId) button[type=submit]");
  await page.getByText("Varyasyon kaydedildi.").waitFor();
  await page.selectOption("#sizeId", { label: "Mural · Mural 96 × 72 in" });
  await page.fill("#price", "199");
  await page.click("form:has(#materialId) button[type=submit]");
  await page.getByText("Varyasyon kaydedildi.").waitFor();
  await page.goto(`${productUrl}?tab=pricing`);
  check("Negatif katkı kârı tespit edilir", (await page.getByText("Negatif kâr").count()) === 1);
  check("Eksik maliyet tahmin edilmez", (await page.getByText("Maliyet eksik").count()) === 1);
  await shot("04-product-pricing");

  // Artwork yükle
  await page.goto(`${productUrl}?tab=design`);
  await page.setInputFiles("#file", pngPath);
  await page.click("form:has(#file) button[type=submit]");
  await page.getByText(/Yüklendi: 1400×2100 px/).waitFor();
  const stored = walk(path.join(DATA_DIR, "storage")).filter((f) => f.endsWith("pattern.png"));
  check("Orijinal dosya bit-bit aynı saklanır (SHA-256)", stored.length === 1 && sha(readFileSync(stored[0])) === pngHash);
  check("Etkin DPI hesaplanır (1400 px / 28 in = 50 DPI)", (await page.getByText("50 DPI").count()) > 0);
  await page.setInputFiles("#file", pngPath);
  await page.click("form:has(#file) button[type=submit]");
  await page.getByText(/zaten yüklenmiş/).waitFor();
  check("Aynı dosya ikinci kez yüklenmez", true);
  const img = await page.request.get(`${BASE}${await page.locator("img[alt$='artwork']").first().getAttribute("src")}`);
  check("Artwork API orijinal baytları döndürür", sha(Buffer.from(await img.body())) === pngHash);
  await shot("05-product-design");

  // Yayına hazır kapısı
  await page.goto(productUrl);
  await page.selectOption("#status", "READY_TO_PUBLISH");
  await page.click("form:has(#status) button[type=submit]");
  await page.getByText("Yayına hazır koşulları karşılanmıyor.").waitFor();
  check("Kontroller tamamlanmadan READY_TO_PUBLISH engellenir", true);
  await page.selectOption("#status", "PUBLISHED");
  await page.click("form:has(#status) button[type=submit]");
  await page.getByText("Bu geçiş için onay kutusunu işaretleyin.").waitFor();
  check("Kullanıcı onayı olmadan PUBLISHED olmaz", true);

  // Fiyat hesaplayıcı
  await page.goto(`${BASE}/pricing`);
  await page.fill("#price", "150");
  await page.fill("#productionCost", "60");
  await page.fill("#shippingCost", "15");
  await page.click("form:has(#productionCost) button[type=submit]");
  await page.getByText("Önerilen normal fiyat").waitFor();
  check("Fiyat hesaplayıcı ABD ücretleriyle çalışır ve vergi oranı eksikse uyarır",
    (await page.getByText(/Ücret tablosu doğrulanmadı/).count()) === 0 && (await page.getByText(/satış vergisi oranı girilmedi/).count()) > 0);
  check("Hesaplamadan sonra girilen değerler formda kalır", (await page.inputValue("#productionCost")) === "60");
  await page.fill("#buyerSalesTaxPct", "8");
  await page.click("form:has(#productionCost) button[type=submit]");
  await page.getByText(/satış vergisi oranı girilmedi/).waitFor({ state: "detached", timeout: 10_000 });
  check("Satış vergisi oranı girilince uyarı kalkar", true);
  await shot("06-pricing");

  // CSV içe aktarma → dashboard
  await page.goto(`${BASE}/analytics`);
  await page.locator("input[type=file]").first().setInputFiles(ordersCsv);
  await page.getByRole("button", { name: "Siparişleri içe aktar", exact: true }).click();
  await page.getByText("2 sipariş içe aktarıldı").waitFor();
  check("Sipariş CSV içe aktarılır", true);
  await page.goto(`${BASE}/`);
  const todayCard = page.locator("div", { has: page.getByText("Bugün (tam boy)", { exact: true }) }).last();
  check("Numune tam boydan ayrı sayılır", (await todayCard.innerText()).includes("1 numune"));

  // Demo verisi
  await page.goto(`${BASE}/settings`);
  await page.goto(`${BASE}/`);
  check("Gerçek veri varken demo oluşturma butonu gösterilmez", (await page.getByRole("button", { name: "Demo verisi oluştur" }).count()) === 0);
  await shot("07-dashboard-real");

  // Gizli anahtar sızıntısı
  let leaked = false;
  for (const p of ["/", "/settings/integrations", "/products", "/pricing"]) {
    const html = await (await page.request.get(`${BASE}${p}`)).text();
    if (SECRET && html.includes(SECRET)) leaked = true;
    for (const src of [...html.matchAll(/src="(\/_next\/static\/[^"]+\.js)"/g)].map((m) => m[1])) {
      if (SECRET && (await (await page.request.get(`${BASE}${src}`)).text()).includes(SECRET)) leaked = true;
    }
  }
  check("API anahtarı HTML/JS paketlerinde görünmez", !leaked);
  // Entegrasyon anahtarları (panelden giriş, maskeleme, silme)
  await page.goto(`${BASE}/settings/integrations`);
  const claudeCard = page.locator('[data-integration="anthropic"]');
  check("Ortam değişkenindeki Claude anahtarı maskeli ve test edilmemiş gösterilir",
    (await claudeCard.getByText("Ortam değişkeni", { exact: true }).count()) === 1 && (await claudeCard.getByText("Kaydedildi (test edilmedi)").count()) === 1);

  await page.getByLabel("Claude API API anahtarı", { exact: true }).fill("abc");
  await page.getByRole("button", { name: "Claude API kaydet" }).click();
  await page.getByText("“sk-ant-” ile başlamalı").first().waitFor({ timeout: 10_000 });
  check("Geçersiz Claude anahtarı biçimi reddedilir", true);

  const ETSY_KEY = "etsykeystring-e2e-PANEL-SECRET-9876";
  await page.getByLabel("Etsy Open API v3 Keystring", { exact: true }).fill(ETSY_KEY);
  await page.getByLabel("Etsy Open API v3 Mağaza ID", { exact: true }).fill("12345678");
  await page.getByRole("button", { name: "Etsy Open API v3 kaydet" }).click();
  await page.getByText("Etsy Open API v3: 2 alan kaydedildi").waitFor({ timeout: 10_000 });
  await page.reload();
  const html = await (await page.request.get(`${BASE}/settings/integrations`)).text();
  const storedSecrets = readFileSync(path.join(DATA_DIR, "secrets.json"), "utf8");
  check("Panelden girilen Etsy anahtarı maskelenir, düz metin HTML'de ve diskte yok",
    (await page.getByText("••••9876").count()) === 1 && !html.includes(ETSY_KEY) && !storedSecrets.includes(ETSY_KEY) && storedSecrets.includes("v1."));
  check("Eksik Etsy alanı (shared secret) durumu gösterilir", (await page.locator('[data-integration="etsy"]').getByText("Eksik alan var").count()) === 1);
  await shot("08-integrations");

  await page.goto(`${BASE}/intelligence`);
  const reqText = (await page.locator("main").textContent()) ?? "";
  check("Anahtarı eksik modül hata vermeden 'Anahtar girilmedi' gösterir",
    reqText.includes("Gerekli entegrasyonlar") && reqText.includes("Anahtar girilmedi") && reqText.includes("Kaydedildi (test edilmedi)"));

  await page.goto(`${BASE}/settings/integrations`);
  await page.getByRole("button", { name: "Etsy Open API v3 Keystring değerini sil" }).click();
  await page.getByText("••••9876").waitFor({ state: "detached", timeout: 10_000 });
  check("Panelden girilen anahtar silinebilir", !readFileSync(path.join(DATA_DIR, "secrets.json"), "utf8").includes('"ETSY_API_KEY"'));
  await page.goto(`${BASE}/settings/production`);
  await shot("09-production-settings");
} catch (e) {
  check("Beklenmeyen hata", false, String(e));
  await shot("zz-failure");
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} kontrol geçti`);
process.exit(failed.length ? 1 : 0);
