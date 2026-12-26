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
  await page.goto(`${BASE}/`);
  check("Oturumsuz ana adres ajans tanıtım sayfasını gösterir", new URL(page.url()).pathname === "/" && (await page.getByRole("heading", { level: 1 }).textContent())?.includes("Mermer sandığınız reçine"));
  await shot("54-landing");
  check("Tanıtım 3D figür odaklıdır; duvar kâğıdı anılmaz", !/duvar kâğıdı|wallpaper/i.test(await page.locator("body").innerText()));
  await page.goto(`${BASE}/basvuru?tur=magaza`);
  check("Tanıtımdaki seçim başvuru türünü doldurur", await page.locator("input[name=kind][value=STUDIO_USER]").isChecked());
  await page.goto(`${BASE}/basvuru`);
  check("Başvuru varsayılanı 3D figür üretimidir", (await page.locator("input[name=kind][value=PRODUCTION_CLIENT]").isChecked()) && (await page.locator("input[name=businessType]").inputValue()) === "FIGURE_3D");
  await page.goto(`${BASE}/ana-panel`);
  check("Oturumsuz ana panel /login'e yönlenir", page.url().endsWith("/login"));
  await page.goto(`${BASE}/products`);
  check("Oturumsuz erişim /login'e yönlenir", page.url().endsWith("/login"));
  await shot("01-login");

  await page.fill("#password", "wrong-password-xx");
  await page.click("button[type=submit]");
  await page.getByText("Şifre hatalı.").waitFor();
  check("Hatalı şifre reddedilir", true);

  await page.fill("#password", PASSWORD);
  await page.click("button[type=submit]");
  await page.waitForURL(`${BASE}/ana-panel`);
  check("Giriş başarılı; ana panel yetkisi ana paneli açar", (await page.getByTestId("agency-nav").count()) === 1 && (await page.getByTestId("agency-stats").count()) === 1);
  await shot("55-ana-panel");
  for (const [path, title] of [["magazalar", "Tüm mağazalar"], ["kullanicilar", "Kullanıcılar & yetkiler"], ["ayarlar", "Ana ayarlar"]]) {
    await page.goto(`${BASE}/ana-panel/${path}`);
    check(`Ana panel → ${title} açılır`, (await page.getByRole("heading", { level: 1, name: title }).count()) === 1);
  }
  await page.goto(`${BASE}/platform`);
  check("Eski /platform adresi ana panele yönlenir", page.url().endsWith("/ana-panel/magazalar"));
  await page.getByRole("button", { name: "Paneli aç" }).first().click();
  await page.waitForURL(`${BASE}/`);
  await page.getByText("Henüz gerçek sipariş verisi yok").waitFor();
  check("Boş dashboard sıfır uydurmaz (boş durum gösterilir, sayı kartı yok)", (await page.getByText("Bugün (tam boy)", { exact: true }).count()) === 0);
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
  for (const p of ["/", "/settings/integrations", "/products", "/pricing", "/intelligence", "/opportunities", "/design-studio", "/production"]) {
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
  check("Anahtarı eksik entegrasyon hata vermeden 'Anahtar girilmedi' gösterir",
    reqText.includes("Anahtar girilmedi") && reqText.includes("Kaydedildi (test edilmedi)"));

  await page.goto(`${BASE}/settings/integrations`);
  await page.getByRole("button", { name: "Etsy Open API v3 Keystring değerini sil" }).click();
  await page.getByText("••••9876").waitFor({ state: "detached", timeout: 10_000 });
  check("Panelden girilen anahtar silinebilir", !readFileSync(path.join(DATA_DIR, "secrets.json"), "utf8").includes('"ETSY_API_KEY"'));
  await page.goto(`${BASE}/settings/production`);
  await shot("09-production-settings");

  // ───────────── Faz 2: araştırma ─────────────
  const submit = (name) => page.getByRole("button", { name, exact: true }).click();
  const okText = (t) => page.getByText(t).first().waitFor({ timeout: 15_000 });

  await page.goto(`${BASE}/intelligence`);
  await page.fill("#ds-name", "eRank CSV");
  await submit("Kaynak ekle");
  await okText("Veri kaynağı eklendi.");
  check("Veri kaynağı eklenir", (await page.locator('[data-source="eRank CSV"]').count()) === 1);

  await page.goto(`${BASE}/intelligence/evidence`);
  await page.fill("#ev-metric", "avg_monthly_searches");
  await page.fill("#ev-value", "2400");
  await page.fill("#ev-def", "eRank: Etsy aylık arama tahmini");
  await page.fill("#ev-kw", "Dark Floral Wallpaper");
  await page.selectOption("#isEstimate", "true");
  await submit("Kanıtı kaydet");
  await okText("Kanıt kaydedildi.");
  const evCsv = path.join(tmp, "evidence.csv");
  writeFileSync(evCsv, `collected_at,keyword,metric_name,metric_value,metric_text,metric_definition,is_estimate,confidence\n${today},moody wallpaper,competition,12000,,eRank competing listings,true,0.6\n${today},moody wallpaper,bestseller_badge,,present on 3 of top 10,manual count of page 1,false,80\n`);
  await page.setInputFiles("#csv-evidence", evCsv);
  await submit("İçe aktar");
  await okText("2 kanıt satırı içe aktarıldı.");
  const badCsv = path.join(tmp, "evidence-bad.csv");
  writeFileSync(badCsv, `collected_at,metric_name,metric_value,metric_definition,is_estimate\n${today},x,10,def,true\nnot-a-date,y,abc,,maybe\n`);
  await page.setInputFiles("#csv-evidence", badCsv);
  await submit("İçe aktar");
  await okText("hiçbir satır içe aktarılmadı");
  await page.reload();
  check("Kanıt: manuel + CSV kaydedilir, hatalı CSV hiç satır eklemez", (await page.locator("[data-evidence]").count()) === 3);
  check("Kanıt tahmin/gerçek ayrımı ve keyword normalizasyonu", (await page.getByText("dark floral wallpaper").count()) >= 1 && (await page.getByText("Tahmin", { exact: true }).count()) >= 2);
  await shot("10-evidence");

  await page.goto(`${BASE}/intelligence/keywords`);
  await page.fill("#kw-phrase", "Moody Botanical Wallpaper");
  await page.selectOption("#kw-intent", "PURCHASE");
  await submit("Ekle");
  await okText("Anahtar kelime eklendi.");
  await page.reload();
  check("Keyword eklenir (küçük harfe çevrilir)", (await page.locator('[data-keyword="moody botanical wallpaper"]').count()) === 1);

  await page.goto(`${BASE}/intelligence/competitors`);
  await page.fill("#c-shop", "RoomBloomArt");
  await page.check("input[name=isBenchmark]");
  await submit("Rakibi ekle");
  await okText("Rakip eklendi.");
  const compCsv = path.join(tmp, "competitors.csv");
  const d0 = new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10);
  writeFileSync(compCsv, `shop_name,segment,etsy_listing_id,title,observed_at,review_count,favorite_count,sample_price,full_size_price,estimated_sales,estimates_provider\nRoomBloomArt,POD,111222333,Dark peony wallpaper,${d0},100,1000,6.5,89,,\nRoomBloomArt,POD,111222333,Dark peony wallpaper,${today},130,1200,6.5,92,40,EverBee\nNewShop,EMERGING,444555666,Sage stripe,${today},3,40,,79,,\n`);
  await page.setInputFiles("#csv-competitor-listings", compCsv);
  await submit("İçe aktar");
  await okText("3 gözlem içe aktarıldı (1 yeni mağaza, 2 yeni ilan).");
  await page.reload();
  check("Segment kapsamı uyarısı gösterilir", (await page.getByText("Segment kapsamı eksik").count()) === 1);
  check("Numune ve tam boy fiyat ayrı medyan", (await page.locator('[data-competitor="RoomBloomArt"]').textContent()).includes("$92.00"));
  await page.locator('[data-competitor="RoomBloomArt"] a').click();
  await page.waitForURL(/\/intelligence\/competitors\/[0-9a-f-]{36}$/);
  const listingCard = page.locator('[data-listing="111222333"]');
  const momentumText = (await listingCard.textContent()) ?? "";
  check("Momentum gözlem farkından hesaplanır (3 yorum/gün)", momentumText.includes("Yorum: 3/gün"));
  check("Tahmini satış 'Tahmin · EverBee' olarak işaretlenir", momentumText.includes("Tahmin · EverBee"));
  await shot("11-competitor");

  await page.goto(`${BASE}/intelligence/pinterest`);
  await page.fill("#pt-term", "moody floral bedroom");
  await page.fill("#pt-growth", "35");
  await page.selectOption("#pt-est", "false");
  await submit("Kaydet");
  await okText("Pinterest trendi kaydedildi.");
  await page.reload();
  check("Pinterest trendi kaydedilir", (await page.locator('[data-trend="moody floral bedroom"]').count()) === 1);

  // ───────────── Fırsat motoru ─────────────
  await page.goto(`${BASE}/opportunities/new`);
  await page.fill("#o-concept", "Moody dark peony seamless wallpaper");
  await page.selectOption("#o-type", "SEAMLESS_WALLPAPER");
  await page.fill("#o-pk", "dark floral wallpaper");
  await page.fill("#o-mot", "open peonies with ruffled petals, trailing ivy");
  await page.fill("#o-pal", "Ink Black #1E1D1B, Antique Gold #B08D57");
  await page.locator("input[name=evidenceIds]").first().check();
  await page.locator("input[name=pinterestIds]").first().check();
  await submit("Fırsatı oluştur");
  await page.waitForURL(/\/opportunities\/[0-9a-f-]{36}$/);
  const oppUrl = page.url();
  await page.fill('[name="etsyDemand_value"]', "80");
  await page.fill('[name="etsyDemand_confidence"]', "0.7");
  await page.fill('[name="salesMomentum_value"]', "70");
  await submit("Skoru hesapla ve kaydet");
  await okText("kanıt/gerekçe de yazılmalı");
  check("Kanıtsız faktör değeri reddedilir", true);
  await page.fill('[name="etsyDemand_source"]', "eRank 2.4k aylık arama (tahmin)");
  await page.fill('[name="salesMomentum_source"]', "RoomBloomArt ilanı 3 yorum/gün");
  await page.fill('[name="salesMomentum_confidence"]', "0.6");
  await submit("Skoru hesapla ve kaydet");
  await okText("(geçici)");
  await page.reload();
  // (80*25 + 70*15) / 40 = 76.3 ; güven = 0.7*25 + 0.6*15 = 26.5
  check("Skor eksik faktörleri sıfır saymadan yeniden normalize eder", (await page.getByTestId("opportunity-score").textContent()).trim() === "76.3");
  check("Veri güveni ayrı hesaplanır ve kuyruk engellenir",
    (await page.getByTestId("data-confidence").textContent()).trim() === "26.5" && (await page.getByText("Otomatik kuyruğa alınmaz").count()) === 1);
  check("Bağlı kanıtlar listelenir", (await page.getByText("Bağlı kanıtlar (2)").count()) === 1);
  await shot("12-opportunity");

  await page.fill("#cv-name", "Midnight Peony");
  await submit("Ürün + brief oluştur");
  await page.waitForURL(/\/design-studio\/[0-9a-f-]{36}$/);
  const designUrl = page.url();
  check("Fırsat ürüne + Design v1 brief'ine dönüşür (motif ve palet taşınır)",
    (await page.inputValue("#b-motifs")).includes("open peonies") && (await page.inputValue("#b-pal")).includes("#1E1D1B"));

  // ───────────── Faz 3: brief, prompt, QC ─────────────
  await page.selectOption("#b-rt", "STRAIGHT");
  await page.fill("#b-rw", "10");
  await page.fill("#b-rh", "15");
  await page.fill("#b-scale", "main bloom about 4 in wide");
  await submit("Brief'i kaydet");
  await okText("Brief kaydedildi.");
  await submit("Prompt oluştur");
  await okText("İngilizce tasarım promptu oluşturuldu.");
  await page.reload();
  const promptText = (await page.getByTestId("design-prompt").textContent()) ?? "";
  check("İngilizce seamless prompt: iki yönlü tekrar, ölçü, renk kodları, yasaklar",
    promptText.includes("seamless both horizontally and vertically") && promptText.includes("10 × 15 in") && promptText.includes("#1E1D1B") && promptText.includes("no watermark"));

  // 10×15 in @150 DPI = 1500×2250; 250 px periyot hem genişliği hem yüksekliği tam böler → kesintisiz
  const seamlessPng = path.join(tmp, "seamless.png");
  const seamlessBuf = await sharp({ create: { width: 1500, height: 2250, channels: 3, background: { r: 30, g: 29, b: 27 } } })
    .composite([{ input: Buffer.from('<svg width="250" height="250"><circle cx="125" cy="125" r="70" fill="#b08d57"/><circle cx="0" cy="0" r="40" fill="#c9a3a0"/><circle cx="250" cy="0" r="40" fill="#c9a3a0"/><circle cx="0" cy="250" r="40" fill="#c9a3a0"/><circle cx="250" cy="250" r="40" fill="#c9a3a0"/></svg>'), tile: true }])
    .png()
    .toBuffer();
  writeFileSync(seamlessPng, seamlessBuf);
  await page.setInputFiles("#file", seamlessPng);
  await page.getByRole("button", { name: "ORIGINAL olarak yükle" }).click();
  await okText("Yüklendi: 1500×2250 px");
  await page.reload();
  await submit("Otomatik QC çalıştır");
  await okText("Görsel kontrol bekleniyor");
  await page.reload();
  const qcRow = (n) => page.locator(`[data-check="${n}"]`).first().textContent();
  check("Seamless dosyada yatay/dikey/köşe seam geçer", (await qcRow("SEAM_HORIZONTAL")).includes("Geçti") && (await qcRow("SEAM_VERTICAL")).includes("Geçti") && (await qcRow("SEAM_CORNER")).includes("Geçti"));
  check("Etkin DPI 150 ve 150 DPI varsayımı açıkça işaretli", (await qcRow("EFFECTIVE_DPI")).includes("150 DPI") && (await qcRow("EFFECTIVE_DPI")).includes("VARSAYIM"));
  const artId = (await page.locator("img[alt='2×2 tekrar önizlemesi']").getAttribute("src")).split("/")[3];
  const prev = await page.request.get(`${BASE}/api/artwork/${artId}/repeat?n=3`);
  const prevMeta = await sharp(Buffer.from(await prev.body())).metadata();
  check("3×3 tekrar önizlemesi üretilir (yetkili rota, JPEG)", prev.status() === 200 && prevMeta.format === "jpeg" && prevMeta.width === 900);
  await page.check("input[name=decision][value=pass]");
  await submit("Görsel kontrolü kaydet");
  await okText("Görsel kontrol onaylandı.");
  await submit("Baskıya onayla (PRINT_APPROVED)");
  await okText("Minimum DPI Printseekers tarafından doğrulanmadı");
  check("Doğrulanmamış Printseekers DPI'ı ile PRINT_APPROVED engellenir", true);
  await shot("13-design-studio");

  // ───────────── Üretim kataloğu ─────────────
  await page.goto(`${BASE}/production`);
  await page.selectOption("#sc-type", "SEAMLESS_WALLPAPER");
  await page.fill("#sc-dpi", "150");
  await page.selectOption("#sc-ver", "VERIFIED");
  await submit("Satırı ekle");
  await okText("doğrulama tarihi ve kaynağı");
  check("Katalogda kaynaksız 'Doğrulandı' reddedilir", true);
  await page.fill("#sc-vd", today);
  await page.fill("#sc-vs", "Printseekers e-posta (e2e test)");
  await page.fill("#sc-cost", "42.50");
  await submit("Satırı ekle");
  await okText("Katalog satırı eklendi.");
  await shot("14-production-catalog");

  await page.goto(designUrl);
  await submit("Otomatik QC'yi yeniden çalıştır");
  await okText("Görsel kontrol bekleniyor");
  await page.reload();
  check("QC artık doğrulanmış katalog DPI'ını kullanır", (await qcRow("EFFECTIVE_DPI")).includes("Printseekers katalog"));
  await page.check("input[name=decision][value=pass]");
  await submit("Görsel kontrolü kaydet");
  await okText("Görsel kontrol onaylandı.");
  await submit("Baskıya onayla (PRINT_APPROVED)");
  await okText("PRINT_APPROVED kopyası oluşturuldu");
  const seamlessFiles = walk(path.join(DATA_DIR, "storage")).filter((f) => f.includes("seamless.png"));
  check("PRINT_APPROVED kopya oluşur, orijinal değişmez (SHA-256 aynı)", seamlessFiles.length === 2 && seamlessFiles.every((f) => sha(readFileSync(f)) === sha(seamlessBuf)));
  await page.reload();
  check("Ürün QC durumu 'QC geçti'", (await page.getByText("QC geçti").count()) >= 1);
  await page.goto(oppUrl);
  check("Dönüştürülen fırsat ürüne bağlanır", (await page.getByText("Bu fırsat ürüne dönüştürüldü").count()) === 1);

  // ───────────── Faz 4: mockup motoru ─────────────
  const pid = designUrl.split("/").pop();
  await page.goto(`${BASE}/mockup-studio?product=${pid}`);
  const roomPrompt = (await page.getByTestId("room-prompt").textContent()) ?? "";
  check("Aşama 1 boş oda prompt'u: boş duvar ister, deseni tarif etmez", roomPrompt.includes("completely blank") && !/peon/i.test(roomPrompt) && roomPrompt.includes("No text, no logo"));
  check("Ürüne göre sahne önerileri + yakın çekim", ((await page.getByTestId("scene-suggestions").textContent()) ?? "").includes("Architectural Close-Up"));

  // Sentetik boş oda: soldan ışık alan bej duvar, koyu zemin, duvar önünde koltuk
  const roomPath = path.join(tmp, "room.jpg");
  const roomSvg = `<svg width="1600" height="1200" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="l" x1="0" x2="1"><stop offset="0" stop-color="#f3ede2"/><stop offset="1" stop-color="#cfc6b6"/></linearGradient></defs>
    <rect width="1600" height="1200" fill="#e9e2d6"/><polygon points="200,150 1400,170 1390,900 210,920" fill="url(#l)"/>
    <rect y="920" width="1600" height="280" fill="#8a6f52"/><rect x="520" y="760" width="560" height="240" rx="30" fill="#7d8a7a"/></svg>`;
  writeFileSync(roomPath, await sharp(Buffer.from(roomSvg)).jpeg({ quality: 92 }).toBuffer());
  await page.setInputFiles("#room-file", roomPath);
  await page.fill("#room-name", "E2E living room");
  await page.fill("#room-ww", "144");
  await page.fill("#room-wh", "96");
  await page.uncheck("input[name=wallDimsApproximate]");
  await submit("Oda görselini yükle ve duvarı tanımla");
  await page.waitForURL(/\/mockup-studio\/templates\//, { timeout: 15_000 });
  const editor = page.getByTestId("wall-editor");
  await editor.waitFor();
  const box = await editor.boundingBox();
  // Öğeye göreli tıklama: Playwright gerekirse kaydırır (sayfa üstündeki sekmeler editörü aşağı itebilir).
  const at = async ([x, y]) => editor.click({ position: { x: (x / 1600) * box.width, y: (y / 1200) * box.height } });
  for (const p of [[200, 150], [1400, 170], [1390, 900], [210, 920]]) await at(p);
  await page.getByRole("tab", { name: "3 · Mobilya maskeleri" }).click();
  for (const p of [[520, 760], [1080, 760], [1080, 1000], [520, 1000]]) await at(p);
  await page.getByRole("button", { name: /Maskeyi kapat/ }).click();
  await page.getByTestId("calibration-preview").waitFor();
  await submit("Şablonu kaydet");
  await okText("Şablon kaydedildi.");
  await page.waitForTimeout(500);
  await shot("15-mockup-template");

  await page.goto(`${BASE}/mockup-studio/${pid}`);
  await page.getByTestId("mockup-preview").waitFor();
  await page.waitForFunction(() => {
    const c = document.querySelector("[data-testid=mockup-preview]");
    return c && c.width === 800 && c.getContext("2d").getImageData(400, 200, 1, 1).data[3] === 255;
  }, null, { timeout: 15_000 });
  check("Tarayıcı önizlemesi aynı compositing çekirdeğiyle çizilir", true);
  await page.getByRole("button", { name: "Mockup oluştur (3200×2400)" }).click();
  await okText("Mockup oluşturuldu (3200×2400)");
  await page.reload();
  const mockupRow = (n) => page.locator(`[data-testid=mockup-qc] [data-check="${n}"]`).first().textContent();
  check("Kaynak sadakati (ters perspektif) geçer", (await mockupRow("SOURCE_FIDELITY")).includes("Geçti"));
  check("Mobilya maskesi QC'de sayılır", (await mockupRow("FURNITURE_OCCLUSION")).includes("1 maske"));
  check("AI oda bildirimi QC raporunda", (await mockupRow("ROOM_SOURCE_DISCLOSURE")).includes("AI üretimi"));
  const mockupId = (await page.locator("img[alt='Hero (ilk görsel) mockup']").first().getAttribute("src")).split("/").pop();
  const dl = await page.request.get(`${BASE}/api/mockups/${mockupId}?download=1`);
  const dlBuf = await dl.body();
  const dlMeta = await sharp(dlBuf).metadata();
  check("Export: 3200×2400 sRGB JPEG, onaysız dosya DRAFT adlı",
    dl.status() === 200 && dlMeta.width === 3200 && dlMeta.height === 2400 && dlMeta.format === "jpeg" && Boolean(dlMeta.icc) && (dl.headers()["content-disposition"] ?? "").includes("_DRAFT"));
  check("Mockup kaynak SHA-256'yı taşır", dl.headers()["x-source-sha256"]?.length === 64);
  const rect = await page.request.get(`${BASE}/api/mockups/${mockupId}/rectified`);
  check("Ters perspektifle düzleştirilmiş duvar üretilir", rect.status() === 200 && (await sharp(await rect.body()).metadata()).width === 900);
  await page.check("input[name=decision][value=pass]");
  await submit("Görsel kontrolü kaydet");
  await okText("Onaylamak için kontrol listesindeki tüm maddeleri");
  check("Görsel kontrol listesi eksikse onay reddedilir", true);
  for (const k of ["lighting", "realism", "motif", "occlusion", "square"]) await page.check(`input[name=${k}]`);
  await submit("Görsel kontrolü kaydet");
  // Onaydan sonra kontrol formu kalkar, kart APPROVED durumuna geçer
  await page.locator("[data-mockup][data-status=APPROVED]").first().waitFor({ timeout: 15_000 });
  const dl2 = await page.request.get(`${BASE}/api/mockups/${mockupId}?download=1`);
  check("Onaylı mockup DRAFT eki olmadan indirilir", !(dl2.headers()["content-disposition"] ?? "").includes("_DRAFT"));
  await page.selectOption("#m-format", "SQUARE_1_1");
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: "Mockup oluştur (2000×2000)" }).click();
  await okText("Mockup oluşturuldu (2000×2000)");
  await page.reload();
  const sq = page.locator("[data-mockup] img[alt='Hero (ilk görsel) mockup']").first();
  const sqMeta = await sharp(await (await page.request.get(`${BASE}${await sq.getAttribute("src")}`)).body()).metadata();
  check("Kare export 2000×2000", sqMeta.width === 2000 && sqMeta.height === 2000);
  const after = walk(path.join(DATA_DIR, "storage")).filter((f) => f.includes("seamless.png"));
  check("Mockup üretimi sonrası orijinal desen değişmedi", after.every((f) => sha(readFileSync(f)) === sha(seamlessBuf)));
  await shot("16-mockup-product");
  await page.goto(`${BASE}/mockup-studio`);
  await shot("17-mockup-studio");

  // ───────────── Çoklu mağaza + 3D figür hattı ─────────────
  await page.goto(`${BASE}/settings/shops`);
  await page.fill("#shop-name", "MinorDeitiesUS");
  await page.selectOption("#shop-type", "FIGURE_3D");
  await page.fill("#shop-sku", "MD");
  await submit("Mağazayı oluştur");
  await page.waitForURL(`${BASE}/settings`);
  check("Yeni figür mağazası oluşturulur ve etkin olur", (await page.locator("#shopId").inputValue()) !== "default" && (await page.locator("#shopId option:checked").textContent()) === "MinorDeitiesUS");
  const navText = (await page.locator("nav[aria-label='Ana menü']").textContent()) ?? "";
  await page.goto(`${BASE}/products`);
  const tabText = (await page.locator("[data-testid='section-tabs']").textContent()) ?? "";
  check("Figür mağazasında duvar kâğıdına özgü sekmeler gizlenir", navText.includes("Müşteriler") && !tabText.includes("Tasarım stüdyosu") && !tabText.includes("Mockup stüdyosu") && tabText.includes("Fiyat hesaplayıcı"));
  check("Mağazalar arası veri ayrımı: duvar kâğıdı ürünleri görünmez", ((await page.locator("main").textContent()) ?? "").includes("VF-") === false);

  await page.goto(`${BASE}/settings/figures`);
  for (const [id, v] of [["resinCostPerMl", "0.03"], ["plaCostPerGram", "0.02"], ["machineCostPerHour", "0.5"], ["prepLaborPerHour", "15"], ["paintLaborPerHour", "20"], ["failureAllowancePct", "10"], ["activeSalePct", "45"], ["saleStartedOn", "2026-09-01"]])
    await page.fill(`#${id}`, v);
  await submit("Kaydet");
  await okText("Atölye oranları kaydedildi.");
  await page.reload();
  check("Uzun süren indirim için Etsy rehberine dayalı uyarı", (await page.getByText("gündür sürüyor").count()) >= 1);

  await page.goto(`${BASE}/products/new`);
  const typeOptions = await page.locator("#productType option").allTextContents();
  check("Figür mağazasında yalnızca figür ürün tipleri", typeOptions.length === 3 && typeOptions.every((t) => t.includes("figür")));
  await page.fill("#name", "Apollo");
  await page.fill("#primaryKeyword", "greek god statue");
  await page.fill("#designStyle", "Greek Mythology God");
  await page.fill("#processingTimeDays", "5");
  await submit("Ürünü oluştur");
  await page.waitForURL(/\/products\/[0-9a-f-]{36}$/);
  const figUrl = page.url();
  check("Figür ürünü MD- SKU ile oluşur", (await page.getByText(/MD-\d{4}/).count()) >= 1);

  await page.goto(`${figUrl}?tab=figure`);
  await page.fill("#characterName", "Apollo");
  await page.fill("#shopSection", "Mythology & History");
  await page.fill("#franchise", "Greek Mythology");
  await submit("Kaydet");
  await okText("Kaydedildi.");
  await page.reload();
  check(
    "Figür bilgisi lisans alanı istemeden kaydedilir",
    (await page.locator("#designOrigin, #licenseUrl, #ipCategory").count()) === 0 && (await page.inputValue("#characterName")) === "Apollo",
  );
  await shot("15-figure-info");

  await page.goto(`${figUrl}?tab=variants`);
  await page.getByText("Tek varyasyon ekle").click();
  await page.selectOption("#printMaterial-new", "RESIN");
  for (const [id, v] of [["materialQty-new", "200"], ["printHours-new", "8"], ["prepHours-new", "1"], ["packagingCost-new", "4"], ["shippingCost-new", "12"], ["shippingCharged-new", "0"], ["price-new", "160"]])
    await page.fill(`#${id}`, v);
  await submit("Varyasyon ekle");
  await okText("Varyasyon kaydedildi.");
  await page.reload();
  check("Birim maliyet atölye oranlarıyla hesaplanır ($30.00)", (await page.getByText("$30.00").count()) >= 1);
  await shot("16-figure-variants");

  await page.goto(`${figUrl}?tab=pricing`);
  check("Kârlılık indirimli fiyattan hesaplanır ($160 → $88)", (await page.getByText("$88.00").count()) >= 1 && (await page.getByText("%45 indirim").count()) >= 1);
  await shot("17-figure-pricing");

  await page.goto(`${figUrl}?tab=listing`);
  const title = (await page.getByTestId("listing-title").textContent()) ?? "";
  check("US English ilan başlığı üretilir", title.startsWith("Apollo Figure, Greek Mythology God, 3D Printed Collectible Statue"));
  await shot("18-figure-listing");
  check("Kural seti komut paneli KISA İLAN + 30 komut sunar (panel-2.0)", (await page.locator("#figure-command option").count()) === 31);
  await page.selectOption("#figure-command", "tagset");
  check("Seçilen komut ürün verisiyle birleşir", /KOMUT 05 \/ 13 ETİKET[\s\S]*<<<VERI/.test((await page.getByTestId("figure-commands").textContent()) ?? ""));
  await page.getByTestId("figure-commands").scrollIntoViewIfNeeded();
  await shot("46-figure-commands");

  // İlan oluştur (figür): ürün kartı açmadan görsel + kısa bilgi → kural seti promptu / AI taslağı
  await page.goto(`${BASE}/listings/from-image`);
  await page.waitForURL(`${BASE}/listings/new`);
  check("Eski Görselden ilan adresi İlan oluştur'a yönlenir; figür formu açılır", (await page.getByTestId("image-listing").count()) === 1);
  await page.setInputFiles("#image-listing-files", pngPath);
  await page.getByTestId("image-listing-thumbs").waitFor();
  await page.fill("#il-character", "Orin");
  await page.fill("#il-sizes", "6 in, 45 cm");
  const ilSizes = (await page.getByTestId("image-listing-sizes").textContent()) ?? "";
  check("Boylar cm ve malzemeye çevrilir (40 cm eşiği)", ilSizes.includes("15.24 cm · Resin") && ilSizes.includes("45 cm · PLA"));
  const sizeOpts = await page.locator("[data-size-option]").count();
  check("Mağazanın tüm boyları seçilebilir ve varsayılan seçili gelir", sizeOpts > 0 && (await page.locator("[data-size-option]:checked").count()) === sizeOpts, `${sizeOpts} boy`);
  await page.check("#il-sfw");
  await page.check("#il-nsfw");
  const ilPrompt = (await page.getByTestId("image-listing-prompt").textContent()) ?? "";
  check(
    "Varsayılan tam ilan: YENİ İLAN + tek seferde teslim, görsel, seçili boylar ve SFW/NSFW",
    /KOMUT 01 \/ YENİ İLAN/.test(ilPrompt) && ilPrompt.includes("TEK SEFERDE TAM İLAN") && ilPrompt.includes('"file": "pattern.png"') && ilPrompt.includes('"character": "Orin"') && ilPrompt.includes('"label": "12 inch / 30.5 cm"') && /"editions": \[\s*"SFW",\s*"NSFW"\s*\]/.test(ilPrompt),
  );
  await page.getByTestId("listing-mode").getByRole("button", { name: /Tek komut/ }).click();
  check("Tek komut modunda kural setinin tüm komutları (KISA İLAN + 30, 5'i önerilen)", (await page.locator("#image-listing-command option").count()) === 31 && (await page.locator("#image-listing-command optgroup").first().locator("option").count()) === 5);
  await page.selectOption("#image-listing-command", "audit");
  await page.fill("#il-extra", "Orin Wanderer Figure, 3D Printed Statue");
  const ilAudit = (await page.getByTestId("image-listing-prompt").textContent()) ?? "";
  check("Diğer komut ek metni kendi girdisine taşır (SEO KONTROLÜ → listing)", /KOMUT 17 \/ SEO KONTROLÜ/.test(ilAudit) && ilAudit.includes('"listing": "Orin Wanderer Figure, 3D Printed Statue"'));
  await page.getByTestId("listing-mode").getByRole("button", { name: /Tam ilan/ }).click();
  await shot("50-figure-quick-listing");

  await page.goto(figUrl);
  await page.selectOption("#status", "READY_TO_PUBLISH");
  await submit("Durumu güncelle");
  await okText("Durum güncellendi.");
  check("Lisans bilgisi olmadan, maliyet + ilan hazırsa READY_TO_PUBLISH geçer", true);

  // ───────────── Satış kanalları + figür çeşitleri ─────────────
  await page.goto(`${BASE}/channels`);
  check("Mağaza Etsy kanalıyla başlar", (await page.locator("[data-channel-card='Etsy']").count()) === 1);
  await page.selectOption("#kind", "SHOPIFY");
  for (const [id, v] of [["name-new", "Shopify"], ["adj-new", "-45"], ["com-new", "0"], ["pay-new", "2.9"], ["fix-new", "0.30"]]) await page.fill(`#${id}`, v);
  await submit("Kanalı ekle");
  await okText("Kanal eklendi.");
  await page.reload();
  check("Shopify kanalı eklenir; anahtar yoksa açıkça söylenir ve ikinci Shopify önerilmez", ((await page.locator("[data-channel-card='Shopify']").textContent()) ?? "").includes("Anahtar girilmedi") && (await page.locator("#kind option[value=SHOPIFY]").count()) === 0);
  await shot("51-channels");
  await page.goto(`${figUrl}?tab=channels`);
  const shopifyCard = page.locator("[data-channel='Shopify']");
  const etsyChannel = page.locator("[data-channel='Etsy']");
  check("Figürün kanal fiyatı ve kârı kanal bazında hesaplanır ($160 − %45 = $88)", ((await shopifyCard.textContent()) ?? "").includes("$88.00") && ((await etsyChannel.textContent()) ?? "").includes("$160.00"));
  check("Anahtar yokken Shopify gönder butonu yerine açıklama var", (await shopifyCard.getByText("Shopify bağlı değil").count()) === 1 && (await shopifyCard.getByRole("button", { name: /taslak gönder/ }).count()) === 0);
  await shot("52-figure-channels");

  const csvHref = await page.getByText("CSV'sini indir").getAttribute("href");
  const csvRes = await page.request.get(`${BASE}${csvHref}`);
  const csvText = await csvRes.text();
  check("Shopify CSV'si: figür türü, taslak, kanal fiyatı", csvRes.status() === 200 && csvText.includes("Option1 name") && csvText.includes("apollo-figure-md-0001") && csvText.includes("3D Printed Figure") && csvText.includes("draft") && csvText.includes("88.00"));
  await etsyChannel.locator("select[name=state]").selectOption("LIVE");
  await etsyChannel.getByRole("button", { name: "Durumu kaydet" }).click();
  await okText("bağlantısını girin");
  check("Bağlantı girilmeden 'Yayında' kaydedilmez", true);
  await etsyChannel.locator("select[name=state]").selectOption("LIVE");
  await etsyChannel.locator("input[name=externalUrl]").fill("https://www.etsy.com/listing/1234567890/apollo-figure");
  await etsyChannel.getByRole("button", { name: "Durumu kaydet" }).click();
  await etsyChannel.locator("span", { hasText: "Yayında (teyitli)" }).first().waitFor({ timeout: 15_000 });
  await page.goto(`${BASE}/channels`);
  check("Kanal tablosu ürünün nerede yayında olduğunu gösterir", ((await page.getByTestId("channel-matrix").locator("tr", { hasText: "Apollo" }).textContent()) ?? "").includes("Yayında"));

  // Figür çeşidi: ayrı akış yok, ilan ve kanal metni çeşide göre değişir
  await page.goto(`${figUrl}?tab=figure`);
  check("Figür çeşitleri yalnızca figür türleridir", (await page.locator("#kind option").count()) === 5 && (await page.inputValue("#kind")) === "FIGURE");
  await page.selectOption("#kind", "BUST");
  await shot("53-figure-kind");
  await submit("Kaydet");
  await okText("Kaydedildi.");
  await page.goto(`${figUrl}?tab=listing`);
  check("Çeşit ilan başlığına yansır (Büst → Bust)", ((await page.getByTestId("listing-title").textContent()) ?? "").startsWith("Apollo Bust, Greek Mythology God, 3D Printed Collectible"));
  const bustCsv = await (await page.request.get(`${BASE}${csvHref}`)).text();
  check("Çeşit Shopify ürün türüne yansır", bustCsv.includes("3D Printed Bust"));
  await page.goto(`${figUrl}?tab=figure`);
  await page.selectOption("#kind", "FIGURE");
  await submit("Kaydet");
  await okText("Kaydedildi.");

  // ───────────── 3D boy listesi, boy maliyeti, müşteri siparişleri ─────────────
  await page.goto(`${BASE}/sizes`);
  check("Boy listesi varsayılan boylarla gelir", (await page.locator("[data-size='12 inch / 30.5 cm']").count()) === 1);
  await page.fill("#new-height", "9");
  await submit("Boyu ekle");
  await okText("9 inch / 22.9 cm eklendi");
  await page.reload();
  const priceRow = (finish) => page.locator(`[data-price-row='9 inch / 22.9 cm ${finish}']`);
  const painted9 = priceRow("PAINTED");
  for (const [n, v] of [["materialCost", "6"], ["printCost", "3"], ["prepCost", "5"], ["paintCost", "25"], ["packagingCost", "2"], ["shippingCost", "9"], ["shippingCharged", "0"], ["salePrice", "159,90"], ["clientPrice", "70"]])
    await painted9.locator(`input[name=${n}]`).fill(v);
  check("Kâr kaydetmeden canlı hesaplanır", /\$/.test((await painted9.locator("[data-profit]").textContent()) ?? "") && ((await painted9.locator("[data-total]").textContent()) ?? "").includes("$50.00"));
  await painted9.locator("input[name=otherCost]").fill("abc");
  check("Geçersiz tutar kaydedilemez", await page.getByRole("button", { name: "Fiyatları kaydet" }).isDisabled());
  await painted9.locator("input[name=otherCost]").fill("");
  await submit("Fiyatları kaydet");
  await okText("1 satır kaydedildi.");
  await page.reload();
  check(
    "Boy × bitiş maliyeti, satış ve müşteri fiyatı kalıcıdır (159,90 → 159.9)",
    (await painted9.locator("input[name=salePrice]").inputValue()) === "159.9" &&
      (await painted9.locator("input[name=clientPrice]").inputValue()) === "70" &&
      ((await painted9.locator("[data-total]").textContent()) ?? "").includes("$50.00"),
  );
  check("Boş maliyet 0 sayılmaz (boyasız satır eksik)", ((await priceRow("UNPAINTED").locator("[data-profit]").textContent()) ?? "").includes("eksik"));
  await shot("35-sizes");

  await page.goto(`${BASE}/materials`);
  await page.fill("#name-new", "Grey ABS-like Resin");
  await page.selectOption("#cat-new", "RESIN");
  await page.selectOption("#unit-new", "ml");
  await page.fill("#size-new", "1000");
  await page.fill("#price-new", "30");
  await submit("Malzemeyi ekle");
  await okText("Grey ABS-like Resin eklendi.");
  await page.reload();
  check("Malzeme birim fiyatı paket fiyatından hesaplanır ($0.0300 / ml)", ((await page.locator("[data-material='Grey ABS-like Resin'] [data-unit-cost]").textContent()) ?? "").includes("$0.0300 / ml"));
  await shot("37-materials");
  await page.goto(`${BASE}/sizes`);
  const r9 = page.locator("[data-size='9 inch / 22.9 cm']");
  await r9.locator("summary").first().click();
  const use9 = r9.locator("[data-usage=PAINTED]");
  await use9.locator("select[name=materialId]").selectOption({ label: "Grey ABS-like Resin (ml, $0.0300 / ml)" });
  await use9.locator("input[name=quantity]").fill("300");
  await use9.getByRole("button", { name: "Ekle", exact: true }).click();
  await okText("Grey ABS-like Resin eklendi.");
  await page.reload();
  const total9m = (await priceRow("PAINTED").locator("[data-total]").textContent()) ?? "";
  check("Malzeme kullanımı boy maliyetine yansır (300 ml × $0.03 = $9 → toplam $53)", total9m.includes("$53.00"), total9m);

  // Ana panel yetkilisi aynı tabloyu mağaza paneline geçmeden düzenler
  await page.goto(`${BASE}/ana-panel/fiyatlar`);
  await priceRow("UNPAINTED").locator("input[name=salePrice]").fill("89");
  await submit("Fiyatları kaydet");
  await okText("1 satır kaydedildi.");
  // Kâr marjı: öneriler anında değişir, Etsy fiyatına alınır ve marj mağazada kalıcıdır
  const suggested9 = priceRow("PAINTED").locator("[data-suggested]");
  const before9 = await suggested9.textContent();
  await page.fill("#target-margin", "10");
  check("Minimum marjın altındaki kâr marjı kaydedilemez", await page.getByRole("button", { name: "Fiyatları kaydet" }).isDisabled());
  await page.fill("#target-margin", "50");
  const after9 = (await suggested9.textContent()) ?? "";
  check("Kâr marjı değişince önerilen fiyat değişir", after9 !== before9 && after9.includes("$"), `${before9} → ${after9}`);
  await suggested9.getByRole("button").click();
  await shot("68-ana-panel-fiyatlar");
  await submit("Fiyatları kaydet");
  await okText("Kâr marjı %50 olarak kaydedildi. 1 satır kaydedildi.");
  await page.reload();
  check(
    "Kâr marjı ve öneriden alınan fiyat kalıcıdır",
    (await page.inputValue("#target-margin")) === "50" && `$${Number(await priceRow("PAINTED").locator("input[name=salePrice]").inputValue()).toFixed(2)}` === after9.trim(),
  );
  await page.goto(`${BASE}/sizes`);
  check("Ana panelde girilen fiyat mağazada görünür", (await priceRow("UNPAINTED").locator("input[name=salePrice]").inputValue()) === "89");

  // Tablo fiyatı figür ürününe yansır; ürüne özel fiyat önce gelir
  await page.goto(`${figUrl}?tab=variants`);
  await submit("Bütün boyları ekle");
  await okText("varyasyon eklendi.");
  await page.goto(`${figUrl}?tab=pricing`);
  const own9 = page.getByLabel("9 inch / 22.9 cm · Painted: normal fiyat");
  check("Ürün fiyatı boşken tablodan gelir", (await own9.inputValue()) === "" && (await own9.getAttribute("placeholder")) === after9.replace("$", "").trim());
  await own9.fill("199");
  await submit("Bu figürün fiyatlarını kaydet");
  await okText("1 varyasyonun fiyatı kaydedildi.");
  await page.reload();
  check("Ürüne özel fiyat kalıcıdır", (await own9.inputValue()) === "199");
  await shot("69-figur-fiyat");

  await page.goto(`${BASE}/clients`);
  await page.fill("#client-name", "Olympus Prints");
  await submit("Müşteriyi ekle");
  await okText("Müşteri eklendi.");
  await page.reload();
  await page.locator("[data-client='Olympus Prints'] a").first().click();
  await page.waitForURL(/\/clients\/[0-9a-f-]{36}$/);
  const sizedCsv = path.join(tmp, "sized-orders.csv");
  writeFileSync(
    sizedCsv,
    "order_id,sale_date,item_name,variations,quantity\n9001,2026-12-05,Athena Statue,\"Size: 9 inch, Finish: Painted\",2\n9002,2026-12-05,Hermes Statue,Size: 10 inch,1\n",
  );
  await page.locator("[data-testid=order-upload] input[type=file]").setInputFiles(sizedCsv);
  await submit("Siparişleri yükle");
  await okText("2 yeni sipariş satırı eklendi");
  await page.goto(`${BASE}/client-orders`);
  const inbox = (await page.getByTestId("client-orders").textContent()) ?? "";
  check("Müşteri siparişleri: tüm müşteriler tek listede, boy tanınır ve boy fiyatı uygulanır ($140)", inbox.includes("Olympus Prints") && inbox.includes("9 inch / 22.9 cm") && inbox.includes("$140.00"), inbox.slice(0, 300));
  await page.selectOption("#f-status", "OPEN");
  await page.selectOption("#f-finish", "PAINTED");
  await page.getByRole("button", { name: "Filtrele", exact: true }).click();
  await page.waitForURL(/finish=PAINTED/);
  const filteredRows = await page.locator("[data-testid=client-orders] tbody tr").count();
  check("Sipariş filtresi (açık + boyalı)", filteredRows === 1);
  await page.locator("[data-testid=client-orders] select[name=status]").first().selectOption("PAINTING");
  await okText("Kaydedildi.");
  await page.locator("[data-testid=client-orders] summary").first().click();
  await page.locator("[data-testid=client-orders] input[name=trackingCode]").first().fill("TRK-1");
  await page.locator("[data-testid=client-orders]").getByRole("button", { name: "Kaydet", exact: true }).first().click();
  await page.locator("[data-testid=client-orders]").getByText("Takip: TRK-1").waitFor();
  await page.goto(`${BASE}/client-orders?status=PAINTING`);
  const painting = (await page.getByTestId("client-orders").textContent()) ?? "";
  check("Durum seçilince kaydolur, takip kodu durumu değiştirmez", (await page.locator("[data-testid=client-orders] tbody tr").count()) === 1 && painting.includes("TRK-1") && painting.includes("sırada: Paketlendi"), painting.slice(0, 300));
  await shot("36-client-orders");

  await page.goto(`${BASE}/settings/integrations`);
  const etsyCard = (await page.locator("[data-integration=etsy]").textContent()) ?? "";
  check("Etsy mağaza ID mağazaya özel, keystring ortak", etsyCard.includes("Bu mağazaya özel") && etsyCard.includes("Tüm mağazalarda ortak"));
  check("Figür mağazasında Printseekers entegrasyonu gizli", (await page.locator("[data-integration=printseekers]").count()) === 0);

  await page.selectOption("#shopId", "default");
  await page.waitForURL(`${BASE}/`);
  await page.goto(`${BASE}/products`);
  const vfRows = (await page.locator("tbody").textContent()) ?? "";
  check("Vesper Fern'e geri dönülür; figür ürünü görünmez", vfRows.includes("VF-") && !vfRows.includes("Apollo"));

  // İlan oluştur (duvar kâğıdı): ürün kartı olmadan görsel + kısa bilgi → Vesper Fern kural seti promptu
  await page.goto(`${BASE}/listings/new`);
  check("Duvar kâğıdı mağazasında ürünsüz görselden ilan formu açılır", (await page.getByTestId("wallpaper-quick-listing").count()) === 1);
  await page.setInputFiles("#image-listing-files", pngPath);
  await page.getByTestId("image-listing-thumbs").waitFor();
  const wqSizeOpts = await page.locator("[data-wq-size]").count();
  const wqMatOpts = await page.locator("[data-wq-material]").count();
  check(
    "Duvar kâğıdında katalog ölçü ve malzemeleri seçilebilir, varsayılan hepsi seçili",
    wqSizeOpts > 0 && (await page.locator("[data-wq-size]:checked").count()) === wqSizeOpts && (await page.locator("[data-wq-material]:checked").count()) === wqMatOpts,
    `${wqSizeOpts} ölçü, ${wqMatOpts} malzeme`,
  );
  await page.getByTestId("wallpaper-size-options").getByRole("button", { name: "Temizle" }).click();
  check("Ölçüler temizlenince seçim kalkar", (await page.locator("[data-wq-size]:checked").count()) === 0);
  await page.getByTestId("wallpaper-size-options").getByRole("button", { name: "Tümünü seç" }).click();
  await page.fill("#wq-name", "Midnight Fern");
  await page.selectOption("#wq-kind", "SEAMLESS");
  const seamlessSizes = await page.locator("[data-wq-size]").evaluateAll((els) => els.map((e) => e.getAttribute("data-wq-size")));
  check("Seamless seçilince mural ölçüleri listeden düşer", seamlessSizes.length > 0 && seamlessSizes.length < wqSizeOpts && seamlessSizes.every((l) => !/^Mural/i.test(l ?? "")), seamlessSizes.join(", "));
  await page.selectOption("#wq-kind", "MURAL");
  const muralSizes = await page.locator("[data-wq-size]").evaluateAll((els) => els.map((e) => e.getAttribute("data-wq-size")));
  check("Mural seçilince panel ölçüleri listeden düşer", muralSizes.length > 0 && muralSizes.every((l) => !/^Panel/i.test(l ?? "")), muralSizes.join(", "));
  await page.selectOption("#wq-kind", "SEAMLESS");
  await page.fill("#wq-keyword", "dark botanical wallpaper");
  await page.fill("#wq-motifs", "fern, moth");
  await page.getByTestId("wallpaper-quick-prompt").filter({ hasText: '"fern"' }).waitFor({ timeout: 5_000 }).catch(() => {});
  const wqPrompt = (await page.getByTestId("wallpaper-quick-prompt").textContent()) ?? "";
  check("Varsayılan tam ilan: 20 İLAN + kontrol + tek seferde teslim, girilen bilgiyle", wqPrompt.startsWith("İLAN") && wqPrompt.includes("TEK SEFERDE TAM İLAN") && wqPrompt.includes('"name": "Midnight Fern"') && wqPrompt.includes('"kind": "SEAMLESS"') && wqPrompt.includes('"file": "pattern.png"'), wqPrompt.slice(0, 120) + " … " + wqPrompt.slice(-400));
  await page.getByTestId("listing-mode").getByRole("button", { name: /Tek komut/ }).click();
  check("Duvar kâğıdı formu 23 promptun hepsini sunar (6'sı ilan grubunda)", (await page.locator("#wallpaper-quick-command option").count()) === 23 && (await page.locator("#wallpaper-quick-command optgroup").first().locator("option").count()) === 6);
  await shot("51-wallpaper-quick-listing");

  {
  // ───────────── Faz 5: Listing & SEO Studio, galeri, export ─────────────
  await page.goto(`${BASE}/listings/${pid}`);
  await submit("İlan oluştur");
  await page.getByTestId("validation-report").waitFor({ timeout: 15_000 });
  await page.reload();
  const title = await page.inputValue("#l-title");
  const tags = (await page.inputValue("#l-tags")).split(",").map((t) => t.trim()).filter(Boolean);
  check("İlan üretilir: başlık ≤140, ≤13 tag, her tag ≤20", title.length > 0 && [...title].length <= 140 && tags.length > 0 && tags.length <= 13 && tags.every((t) => [...t].length <= 20), `${tags.length} tag`);
  const desc = await page.inputValue("#l-desc");
  check("Açıklama oda görsellerinin dijital mockup olduğunu söyler", /mockup/i.test(desc));
  check("Seamless ilanda başlıkta 'mural' geçmez", !/\bmural\b/i.test(title));
  const slot = (s) => page.locator(`[data-testid=gallery-plan] [data-slot=${s}]`).getAttribute("data-slot-status");
  check("Galeri: hero onaylı mockup'tan hazır", (await slot("HERO")) === "READY");
  check("Galeri: gerçek baskı detayı yapay görselle doldurulmaz", (await slot("DETAIL")) === "MISSING");
  check("Galeri: düz desen önizlemesi üretilir", (await slot("FLAT")) === "GENERATED");
  const flat = await page.request.get(`${BASE}/api/listings/${pid}/cards/FLAT`);
  const flatMeta = await sharp(await flat.body()).metadata();
  check("Düz önizleme 3200×2400 JPEG", flat.status() === 200 && flatMeta.width === 3200 && flatMeta.height === 2400);
  check("Doğrulanmış ölçü yokken ölçü kartı üretilmez", (await slot("SIZE_GUIDE")) === "MISSING" && (await page.request.get(`${BASE}/api/listings/${pid}/cards/SIZE_GUIDE`)).status() >= 400);
  await shot("18-listing-studio");

  // Kurallara aykırı düzenleme: 21 karakterlik tag reddedilir
  await page.fill("#l-tags", [...tags.slice(0, 12), "a tag that is too long"].join(", "));
  await submit("Yeni sürüm olarak kaydet");
  await okText("Tag kuralı: en fazla 13 tag");
  check("20 karakteri aşan tag kaydedilmez", true);
  // Doğrulanmamış iddia + rakip/marka: sürüm kaydedilir ama doğrulama hata verir
  await page.fill("#l-tags", tags.join(", "));
  await page.fill("#l-desc", `${desc}\n\nWaterproof and eco-friendly.`);
  await submit("Yeni sürüm olarak kaydet");
  await okText("ama doğrulama hataları var");
  await page.reload();
  check("Doğrulanmamış iddia hata olarak raporlanır", ((await page.getByTestId("validation-report").textContent()) ?? "").includes("Doğrulanmamış iddia"));
  check("Hatalı sürüm export edilemez", (await page.getByTestId("listing-export").count()) === 0);
  const draftVersion = await page.locator("[data-testid=listing-status]").textContent();
  check("Hatalı sürüm taslak kalır", (draftVersion ?? "").includes("Taslak"));
  check("Doğrulanmış malzeme/ölçü yokken ilan onaylanamaz", ((await page.getByTestId("validation-report").textContent()) ?? "").includes("Doğrulanmış malzeme yok"));

  // Katalogda malzemeyi ve bir panel ölçüsünü doğrula, ürüne o varyasyonu ekle
  await page.goto(`${BASE}/settings/production`);
  const matForm = page.locator("form:has(input[name=supplierMaterialId])").first();
  await matForm.locator("select[name=verification]").selectOption("VERIFIED");
  await matForm.getByRole("button", { name: "Kaydet", exact: true }).click();
  await okText("Malzeme kaydedildi.");
  await page.selectOption("#kind", "PANEL");
  await page.fill("#label", "E2E Panel 24 in");
  await page.fill("#widthIn", "24");
  await page.locator("form:has(#label) select[name=verification]").selectOption("VERIFIED");
  await page.locator("form:has(#label) input[name=source]").fill("Printseekers ürün tablosu (e2e)");
  await submit("Ölçüyü ekle");
  await okText("Ölçü kaydedildi.");
  await page.goto(`${BASE}/products/${pid}?tab=variants`);
  await page.selectOption("#sizeId", { label: "Panel · E2E Panel 24 in" });
  await page.fill("#price", "89");
  await page.click("form:has(#materialId) button[type=submit]");
  await page.getByText("Varyasyon kaydedildi.").waitFor();

  await page.goto(`${BASE}/listings/${pid}`);
  await submit("Veriden yeniden oluştur");
  await okText("oluşturuldu ve doğrulandı");
  await page.reload();
  const tags2 = (await page.inputValue("#l-tags")).split(",").map((t) => t.trim()).filter(Boolean);
  check("Seyrek brief'te bile 13 tag üretilir", tags2.length === 13, `${tags2.length} tag`);
  check("Açıklamada doğrulanmış panel ölçüsü yer alır", (await page.inputValue("#l-desc")).includes("24"));
  check("Ölçü rehberi kartı artık üretilir", (await slot("SIZE_GUIDE")) === "GENERATED" && (await slot("MATERIAL_GUIDE")) === "GENERATED");
  const card = await page.request.get(`${BASE}/api/listings/${pid}/cards/SIZE_GUIDE`);
  check("Ölçü rehberi kartı 3200×2400 gerçek metinle", card.status() === 200 && (await sharp(await card.body()).metadata()).width === 3200);
  const valHref = await page.getByTestId("listing-export").getAttribute("href");
  const draftZip = await page.request.get(`${BASE}${valHref}`);
  check("Onaysız (doğrulanmış) sürüm export'u DRAFT adlı", draftZip.status() === 200 && (draftZip.headers()["content-disposition"] ?? "").includes("_DRAFT"));
  await submit("İlanı onayla");
  // Onaydan sonra onay formu kalkar; durum rozetini bekle
  await page.locator("[data-testid=listing-status]", { hasText: "Onaylandı" }).waitFor({ timeout: 15_000 });
  await page.reload();
  check("İlan onaylandı", ((await page.getByTestId("listing-status").textContent()) ?? "").includes("Onaylandı"));
  const zip = await page.request.get(`${BASE}${await page.getByTestId("listing-export").getAttribute("href")}`);
  const zbuf = await zip.body();
  const names = [...zbuf.toString("latin1").matchAll(/(listing\.json|listing\.txt|README\.txt|images\/\d\d_[a-z_]+(?:_DRAFT)?\.(?:jpg|alt\.txt))/g)].map((m) => m[1]);
  check("Onaylı ilan export: ZIP listing.json + README + görseller + alt text", zip.status() === 200 && zbuf.readUInt32LE(0) === 0x04034b50 && names.includes("listing.json") && names.includes("README.txt") && names.some((n) => n.endsWith(".jpg")) && names.some((n) => n.endsWith(".alt.txt")) && !(zip.headers()["content-disposition"] ?? "").includes("_DRAFT"));
  check("Export README eksik gerçek fotoğrafı bildirir", zbuf.toString("utf8").includes("DETAIL"));
  await shot("19-listing-approved");
  check("Duvar kâğıdı prompt paneli 23 komut sunar (vf-gemini-1.0)", (await page.locator("#wallpaper-command option").count()) === 23);
  await page.selectOption("#wallpaper-command", "etsy_research");
  check("Prompt yer tutucuları ürün verisiyle dolar", /ETSY ARAŞTIRMA[\s\S]*(SEAMLESS|MURAL) fiziksel[\s\S]*<<<VERI/.test((await page.getByTestId("wallpaper-commands").textContent()) ?? ""));
  await page.getByTestId("wallpaper-commands").scrollIntoViewIfNeeded();
  await shot("48-wallpaper-commands");
  await page.goto(`${BASE}/listings`);
  await shot("20-listings");
  await page.goto(`${BASE}/products/${pid}?tab=listing`);
  check("Ürün sayfası İlan sekmesi sürümleri listeler", (await page.getByTestId("open-listing-studio").count()) === 1 && (await page.getByText(/^v\d+$/).count()) >= 3);

  // ───────────── Faz 6: Pinterest Marketing Studio ─────────────
  await page.goto(`${BASE}/mockup-studio/${pid}`);
  await page.getByTestId("mockup-preview").waitFor();
  await page.selectOption("#m-role", "PINTEREST");
  await page.selectOption("#m-format", "PORTRAIT_2_3");
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: "Mockup oluştur (1000×1500)" }).click();
  await okText("Mockup oluşturuldu (1000×1500)");
  await page.reload();
  const pinCard = page.locator("[data-mockup=PINTEREST]").first();
  const pinImgSrc = await pinCard.locator("img[alt='Pinterest mockup']").getAttribute("src");
  const pinMeta = await sharp(await (await page.request.get(`${BASE}${pinImgSrc}`)).body()).metadata();
  check("Pinterest mockup'ı odadan ayrıca 2:3 render edilir (1000×1500)", pinMeta.width === 1000 && pinMeta.height === 1500);
  await pinCard.locator("input[name=decision][value=pass]").check();
  for (const k of ["lighting", "realism", "motif", "occlusion", "square"]) await pinCard.locator(`input[name=${k}]`).check();
  await pinCard.getByRole("button", { name: "Görsel kontrolü kaydet", exact: true }).click();
  await page.locator("[data-mockup=PINTEREST][data-status=APPROVED]").first().waitFor({ timeout: 15_000 });

  await page.goto(`${BASE}/pinterest`);
  check("Pinterest modülü açık; anahtarsız entegrasyonlar “Anahtar girilmedi”", (await page.getByText("Anahtar girilmedi").count()) >= 2 && (await page.locator(`a[href="/pinterest/${pid}"]`).count()) === 1);
  await page.goto(`${BASE}/pinterest/${pid}`);
  await page.fill("input[name=etsyListing]", "https://www.etsy.com/listing/1234567890/moody-peony-wallpaper?ref=shop_home");
  await submit("Kaydet");
  await okText("Etsy ilanı bağlandı (1234567890)");
  await submit("Pin taslaklarını oluştur");
  await okText("3 pin taslağı oluşturuldu");
  await page.reload();
  const pinLi = (type) => page.locator(`[data-pin-type=${type}]`).first();
  check("3 içerik türü için taslak pin oluşur", (await page.locator("li[data-pin-status=DRAFT]").count()) === 3);
  const url1 = (await pinLi("PRODUCT_SHOWCASE").getByTestId("pin-url").textContent()) ?? "";
  check("Hedef: Etsy ilanı + UTM", url1.includes("https://www.etsy.com/listing/1234567890") && url1.includes("utm_source=pinterest") && url1.includes("utm_content=product-showcase"));
  const t1 = await pinLi("PRODUCT_SHOWCASE").locator("input[name=title]").inputValue();
  check("Pin başlığı ≤100 karakter, seamless üründe 'mural' yok", [...t1].length <= 100 && !/\bmural\b/i.test(t1));
  await submit("Pin taslaklarını oluştur");
  await okText("Yeni pin oluşturulmadı.");
  check("Aynı içerik tekrar oluşturulmaz (spam önleme)", (await page.locator("li[data-pin-type]").count()) === 3);

  await pinLi("PRODUCT_SHOWCASE").getByRole("button", { name: "İçeriği onayla", exact: true }).click();
  await page.locator("li[data-pin-type=PRODUCT_SHOWCASE][data-pin-status=APPROVED]").waitFor({ timeout: 15_000 });
  const at1 = await pinLi("PRODUCT_SHOWCASE").locator("input[name=at]").inputValue();
  check("Zamanlama önerisi doldurulur (ET)", /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at1), at1);
  await pinLi("PRODUCT_SHOWCASE").getByRole("button", { name: "Zamanla", exact: true }).click();
  await page.locator("li[data-pin-type=PRODUCT_SHOWCASE][data-pin-status=SCHEDULED]").waitFor({ timeout: 15_000 });
  check("Make anahtarı yokken gönderim butonu yerine “Anahtar girilmedi”", (await pinLi("PRODUCT_SHOWCASE").getByText("Anahtar girilmedi").count()) === 1 && (await page.getByRole("button", { name: "Make.com'a gönder" }).count()) === 0);

  await pinLi("ROOM_INSPIRATION").getByRole("button", { name: "İçeriği onayla", exact: true }).click();
  await page.locator("li[data-pin-type=ROOM_INSPIRATION][data-pin-status=APPROVED]").waitFor({ timeout: 15_000 });
  await pinLi("ROOM_INSPIRATION").locator("input[name=at]").fill(at1);
  await pinLi("ROOM_INSPIRATION").getByRole("button", { name: "Zamanla", exact: true }).click();
  await okText("Bu zamana planlanamaz");
  check("Aynı ürün 24 saat içinde ikinci kez planlanamaz", (await page.locator("li[data-pin-type=ROOM_INSPIRATION][data-pin-status=APPROVED]").count()) === 1);

  // Onaylı pin düzenlenirse onay kalkar; doğrulanmamış iddia hata verir
  await pinLi("ROOM_INSPIRATION").locator("input[name=title]").fill("Waterproof Bedroom Wallpaper Ideas");
  await pinLi("ROOM_INSPIRATION").getByRole("button", { name: "Kaydet (onay kaldırılır)", exact: true }).click();
  await okText("Kaydedildi ama doğrulama hataları var.");
  await page.reload();
  check("Düzenlenen pin taslağa döner ve iddia hatası raporlanır", (await page.locator("li[data-pin-type=ROOM_INSPIRATION][data-pin-status=DRAFT]").count()) === 1 && ((await pinLi("ROOM_INSPIRATION").getByTestId("pin-report").textContent()) ?? "").includes("Doğrulanmamış iddia"));

  await page.goto(`${BASE}/pinterest`);
  check("Takvimde zamanlanmış pin görünür", ((await page.getByTestId("pin-calendar").textContent()) ?? "").includes(t1.slice(0, 20)));
  await page.goto(`${BASE}/pinterest/${pid}`);
  await pinLi("PRODUCT_SHOWCASE").locator("input[name=pinUrl]").fill("https://www.pinterest.com/pin/987654321012/");
  await pinLi("PRODUCT_SHOWCASE").getByRole("button", { name: "Yayınlandı olarak işaretle", exact: true }).click();
  await page.locator("li[data-pin-type=PRODUCT_SHOWCASE][data-pin-status=PUBLISHED]").waitFor({ timeout: 15_000 });
  check("Yayın kullanıcı teyidiyle işaretlenir; metrik yokken “Veri yok”", ((await pinLi("PRODUCT_SHOWCASE").getByTestId("pin-metrics").textContent()) ?? "").includes("Veri yok"));
  await shot("21-pinterest-product");

  const pinCsv = path.join(tmp, "pin-metrics.csv");
  writeFileSync(pinCsv, `pin,period_start,period_end,impressions,saves,pin_clicks,outbound_clicks\nhttps://www.pinterest.com/pin/987654321012/,2026-12-01,2026-12-07,1000,12,,25\n`);
  const badCsv = path.join(tmp, "pin-metrics-bad.csv");
  writeFileSync(badCsv, `pin,period_start,period_end,impressions,saves,pin_clicks,outbound_clicks\nhttps://www.pinterest.com/pin/111111111111/,2026-12-01,2026-12-07,5,,,\n`);
  await page.goto(`${BASE}/pinterest`);
  await page.locator("#csv-pinterest-pin-metrics").setInputFiles(badCsv);
  await submit("İçe aktar");
  await okText("satır eşleşmedi; hiçbir satır içe aktarılmadı");
  check("Eşleşmeyen pin metrik CSV'si reddedilir", true);
  await page.locator("#csv-pinterest-pin-metrics").setInputFiles(pinCsv);
  await submit("İçe aktar");
  await okText("1 performans satırı içe aktarıldı");
  await page.reload();
  const perfText = (await page.getByTestId("pin-performance").textContent()) ?? "";
  check("Performans: gösterim ve dış tıklama oranı, eksik pin tıklaması “Veri yok”", perfText.includes("1,000") && perfText.includes("%2.50") && perfText.includes("Veri yok"));
  await shot("22-pinterest");

  // ───────────── Platform: tüm mağazalar + ana ayarlar ─────────────
  await page.goto(`${BASE}/ana-panel/magazalar`);
  check("Tüm mağazalar ekranı mağazaları listeler", ((await page.getByTestId("platform-shops").last().textContent()) ?? "").includes("MinorDeitiesUS"));
  await page.goto(`${BASE}/ana-panel/ayarlar`);
  check("Ana ayarlar başlangıçta sistem varsayılanı", (await page.getByTestId("platform-defaults").getByText("Ayarlandı").count()) === 0);
  await page.goto(`${BASE}/settings/production`);
  await page.getByRole("button", { name: "Bu tabloyu platform varsayılanı yap", exact: true }).click();
  // Başarıdan sonra form kaybolur (mağaza artık platform tablosunu kullanır); bilgi satırı görünür.
  await page.getByText("platformun ana ücret tablosunu").waitFor({ timeout: 15_000 });
  check("Mağaza platform ücret tablosunu kullanır", (await page.getByText("Platform varsayılanı", { exact: true }).count()) >= 1);
  await page.goto(`${BASE}/prompts`);
  check("AI promptları sayfasında MinorDeitiesUS kural seti görünür", ((await page.getByTestId("figure-playbook").textContent()) ?? "").includes("panel-2.0"));
  await shot("47-figure-playbook");
  await page.getByTestId("figure-playbook").locator("select[name=playbookVersion]").selectOption("panel-1.0");
  await page.getByTestId("figure-playbook").getByRole("button", { name: "Sürümü uygula" }).click();
  await page.getByTestId("figure-playbook").getByText("Önceki sürüm seçili").waitFor({ timeout: 15_000 });
  check("Önceki kural seti sürümüne dönülebilir (panel-1.0)", ((await page.getByTestId("figure-playbook").textContent()) ?? "").includes("22 komut"));
  await page.getByTestId("figure-playbook").locator("select[name=playbookVersion]").selectOption("panel-2.0");
  await page.getByTestId("figure-playbook").getByRole("button", { name: "Sürümü uygula" }).click();
  await page.getByTestId("figure-playbook").getByText("En güncel sürüm").waitFor({ timeout: 15_000 });
  check("En güncel sürüme geri dönülür", true);
  check("Duvar kâğıdı kural seti kartı görünür", ((await page.getByTestId("wallpaper-playbook").textContent()) ?? "").includes("vf-gemini-1.0"));
  await shot("49-wallpaper-playbook");
  await page.getByTestId("wallpaper-playbook").locator("select[name=wallpaperPlaybookVersion]").selectOption("vf-legacy");
  await page.getByTestId("wallpaper-playbook").getByRole("button", { name: "Sürümü uygula" }).click();
  await page.getByTestId("wallpaper-playbook").getByText("Önceki sürüm seçili").waitFor({ timeout: 15_000 });
  check("Duvar kâğıdında önceki düzene dönülür (eski AI talimatı)", ((await page.getByTestId("prompt-WALLPAPER_POD").textContent()) ?? "").includes("You write Etsy listing copy for an independent US wallpaper studio"));
  await page.getByTestId("wallpaper-playbook").locator("select[name=wallpaperPlaybookVersion]").selectOption("vf-gemini-1.0");
  await page.getByTestId("wallpaper-playbook").getByRole("button", { name: "Sürümü uygula" }).click();
  await page.getByTestId("wallpaper-playbook").getByText("En güncel sürüm").waitFor({ timeout: 15_000 });
  await page.getByTestId("prompt-WALLPAPER_POD").getByRole("button", { name: /platform varsayılanı yap/ }).click();
  await page.getByTestId("prompt-WALLPAPER_POD").getByText("Platform varsayılanı", { exact: true }).waitFor({ timeout: 15_000 });
  check("Duvar kâğıdı talimatı platform varsayılanı olur", true);
  await page.goto(`${BASE}/ana-panel/ayarlar`);
  check("Ana ayarlarda iki varsayılan ayarlı görünür", (await page.getByTestId("platform-defaults").getByText("Ayarlandı").count()) === 2);
  await shot("45-platform");
  }
} catch (e) {
  check("Beklenmeyen hata", false, String(e));
  await shot("zz-failure");
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} kontrol geçti`);
process.exit(failed.length ? 1 : 0);
