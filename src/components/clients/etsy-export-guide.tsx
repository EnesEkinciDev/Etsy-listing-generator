import { Card, CardHeader } from "@/components/ui";

const ETSY_ORDERS_HELP = "https://help.etsy.com/hc/articles/360000343328";
const ETSY_PAYMENT_HELP = "https://help.etsy.com/hc/articles/115015747228";

/**
 * “Excel'i nereden alırım?” rehberi. Adımlar Etsy Yardım Merkezi'nden 2026-12-05'te
 * doğrulandı (bağlantılar aşağıda). Etsy menü adları ekranda İngilizce göründüğü
 * için kalın olarak İngilizce bırakıldı.
 */
export function EtsyExportGuide({ templateHref, compact = false }: { templateHref?: string; compact?: boolean }) {
  return (
    <div className="space-y-6" data-testid="etsy-export-guide">
      <Card>
        <CardHeader title="1. Sipariş dosyası (Etsy → CSV)" description="Etsy siparişleri bilgisayardan, tarayıcıyla indirilir. Dosya CSV'dir ve Excel'de açılır." />
        <ol className="list-decimal space-y-2 px-10 py-5 text-sm leading-relaxed">
          <li>
            Etsy.com&apos;da oturum açın ve <b>Shop Manager</b>&apos;ı açın.
          </li>
          <li>
            Sol menüde <b>Settings</b> → <b>Options</b>&apos;a gidin.
          </li>
          <li>
            Üstteki <b>Download Data</b> sekmesini açın.
          </li>
          <li>
            <b>Orders</b> bölümünde CSV türü olarak <b>Order Items</b>&apos;ı seçin (önerilen: her ürün ayrı satırdır; ürün adı, varyasyon, adet ve
            teslimat adresi gelir). <b>Orders</b> türü de kabul edilir ama ürün/varyasyon bilgisi içermez.
          </li>
          <li>Ay ve yılı seçin. Bütün yılı indirmek için ayı boş bırakın.</li>
          <li>
            <b>Download CSV</b>&apos;ye tıklayın ve inen dosyayı buraya yükleyin.
          </li>
        </ol>
        {!compact && (
          <div className="space-y-2 border-t border-line px-5 py-4 text-sm text-muted">
            <p>
              Dosyayı Excel&apos;de açıp <b>.xlsx</b> olarak kaydettiyseniz de yükleyebilirsiniz. Başlık satırını (ilk satır) silmeyin ve sütun adlarını
              değiştirmeyin; eski <b>.xls</b> biçimi desteklenmez.
            </p>
            <p>Aynı dosyayı veya üst üste binen ayları tekrar yüklemek sorun değildir: daha önce yüklenen sipariş satırları atlanır.</p>
            <p>
              Mağazanızda <b>Settings</b> menüsünü göremiyorsanız Shop Manager&apos;a tam erişimi olan kişiden (mağaza sahibi) indirmesini isteyin.
            </p>
            {templateHref && (
              <p>
                Etsy dışı siparişler için{" "}
                <a className="text-teal underline" href={templateHref}>
                  boş şablonu indirin
                </a>{" "}
                (order_id, sale_date, item_name, quantity, item_total …), doldurup yükleyin.
              </p>
            )}
            <p>
              Kaynak:{" "}
              <a className="text-teal underline" href={ETSY_ORDERS_HELP} target="_blank" rel="noreferrer">
                Etsy Yardım — How to Download a Spreadsheet of Your Sold Transactions
              </a>
            </p>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader title="2. Kazançlar (Etsy aylık hesap özeti)" description="Aylık rakamlar Etsy ödeme hesabındaki aylık özetten okunur ve portala elle girilir." />
        <ol className="list-decimal space-y-2 px-10 py-5 text-sm leading-relaxed">
          <li>
            <b>Shop Manager</b> → <b>Finances</b> → <b>Payment account</b>&apos;a gidin (Etsy Seller uygulamasında: <b>More</b> → <b>Finances</b>).
          </li>
          <li>
            Sayfanın altındaki <b>View all monthly statements</b>&apos;a tıklayın ve ilgili ayı açın.
          </li>
          <li>
            Satışlar (Sales), Etsy ücretleri (Fees), pazarlama / reklam (Etsy Ads, Offsite Ads) ve net tutarı portaldaki <b>Kazançlar</b> formuna girin.
            Bilmediğiniz alanı boş bırakın; boş alan “veri yok” sayılır, sıfır yazılmaz.
          </li>
        </ol>
        {!compact && (
          <p className="border-t border-line px-5 py-4 text-sm text-muted">
            Kaynak:{" "}
            <a className="text-teal underline" href={ETSY_PAYMENT_HELP} target="_blank" rel="noreferrer">
              Etsy Yardım — How to Manage Your Payment Account
            </a>
          </p>
        )}
      </Card>
    </div>
  );
}
