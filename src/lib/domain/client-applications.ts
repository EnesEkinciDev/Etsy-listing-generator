/**
 * Müşteri kayıt başvuruları: herkese açık /basvuru formu, sahip onayı ve portal
 * karşılama adımları. Saf mantık; UI/DB bağımsız.
 *
 * Kayıt (sign-up) kapalıdır: başvuru yalnızca bir kayıt bırakır. Sahip onaylarsa
 * müşteri kaydı açılır ve portal daveti gönderilir; reddederse hiçbir hesap açılmaz.
 */
import { z } from "zod";
import type { BusinessType } from "./shops";

export const APPLICATION_STATUSES = ["PENDING", "APPROVED", "REJECTED"] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];
export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  PENDING: "Bekliyor",
  APPROVED: "Onaylandı",
  REJECTED: "Reddedildi",
};

/**
 * Başvuru türü. STUDIO_USER: Studio OS'u kendi Etsy mağazası için kullanmak ister;
 * onayda hiçbir mağazaya bağlanmaz, girişte kendi mağazasını ve API anahtarlarını kurar.
 * PRODUCTION_CLIENT: siparişlerini bize ürettirmek ister; onayda müşteri portalı açılır.
 */
export const APPLICATION_KINDS = ["STUDIO_USER", "PRODUCTION_CLIENT"] as const;
export type ApplicationKind = (typeof APPLICATION_KINDS)[number];
export const APPLICATION_KIND_LABELS: Record<ApplicationKind, string> = {
  STUDIO_USER: "Studio OS kullanıcısı (kendi mağazası)",
  PRODUCTION_CLIENT: "Üretim müşterisi (portal)",
};
export const APPLICATION_KIND_OPTIONS: { value: ApplicationKind; label: string; description: string }[] = [
  {
    value: "STUDIO_USER",
    label: "Studio OS'u kendi mağazam için kullanmak",
    description: "Kendi Etsy mağazanızı tanımlar, kendi Etsy API anahtarınızı bağlar; ürün, ilan, fiyat ve satış takibini bu panelden yaparsınız.",
  },
  {
    value: "PRODUCTION_CLIENT",
    label: "Siparişlerimi size ürettirmek",
    description: "Etsy siparişlerinizi biz basıp gönderelim; müşteri portalından sipariş verir, fiyat ve durumu takip edersiniz.",
  },
];

/** Üretim müşterisi başvurusunda seçilen hizmet → hedef mağazanın iş modeli. */
export const APPLICATION_SERVICES: { value: BusinessType; label: string; description: string }[] = [
  { value: "FIGURE_3D", label: "3D figür baskı", description: "Etsy'de sattığınız figürleri biz basıp (isterseniz boyayıp) gönderelim." },
  { value: "WALLPAPER_POD", label: "Duvar kâğıdı baskı", description: "Duvar kâğıdı siparişlerinizin baskı ve gönderimi." },
];

export const MONTHLY_ORDER_OPTIONS = ["1–10", "11–50", "51–200", "200+", "Henüz satış yok"] as const;

export interface ClientApplication {
  id: string;
  kind: ApplicationKind;
  /** Üretim müşterisinde hedef mağaza; Studio OS kullanıcısında null (Supabase satırından gelir). */
  workspaceId?: string | null;
  status: ApplicationStatus;
  contactName: string;
  email: string;
  phone: string | null;
  etsyShopName: string;
  etsyShopUrl: string | null;
  products: string | null;
  monthlyOrders: string | null;
  message: string | null;
  decisionNote: string | null;
  clientId: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

const trimmed = (v: unknown) => (typeof v === "string" ? v.trim() : v);
const blankToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : trimmed(v));

/**
 * Etsy mağaza linki: "etsy.com/shop/Ad", "https://www.etsy.com/shop/Ad" ya da yalnızca
 * mağaza adı girilebilir. Her zaman https://www.etsy.com/shop/<Ad> biçimine çevrilir.
 * Etsy dışı linkler de kabul edilir (kendi siteleri olabilir) ama http(s) olmalıdır.
 */
export function normalizeShopUrl(input: string | null | undefined): string | null {
  const v = (input ?? "").trim();
  if (!v) return null;
  const etsy = /^(?:https?:\/\/)?(?:www\.)?etsy\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?shop\/([A-Za-z0-9_-]{2,60})/i.exec(v);
  if (etsy) return `https://www.etsy.com/shop/${etsy[1]}`;
  if (/^[A-Za-z0-9_-]{2,60}$/.test(v)) return `https://www.etsy.com/shop/${v}`;
  const withProto = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(withProto);
    if (!u.hostname.includes(".")) return null;
    return u.toString();
  } catch {
    return null;
  }
}

const shopUrl = z.preprocess(
  blankToNull,
  z
    .string()
    .max(300, "Link en fazla 300 karakter.")
    .nullable()
    .transform((v, ctx) => {
      if (v === null) return null;
      const n = normalizeShopUrl(v);
      if (!n) {
        ctx.addIssue({ code: "custom", message: "Geçerli bir Etsy mağaza linki girin (ör. etsy.com/shop/MagazaAdi)." });
        return z.NEVER;
      }
      return n;
    }),
);

export const applicationSchema = z.object({
  kind: z.enum(APPLICATION_KINDS, { error: "Ne için başvurduğunuzu seçin." }),
  /** Yalnızca üretim müşterisinde anlamlı; Studio OS kullanıcısında yok sayılır. */
  businessType: z.preprocess((v) => (v === undefined || v === "" ? "FIGURE_3D" : v), z.enum(["FIGURE_3D", "WALLPAPER_POD"], { error: "Hizmet seçin." })),
  contactName: z.preprocess(trimmed, z.string({ error: "Ad soyad gerekli." }).min(2, "Ad soyad en az 2 karakter.").max(120, "Ad soyad en fazla 120 karakter.")),
  email: z.preprocess((v) => (typeof v === "string" ? v.trim().toLowerCase() : v), z.email("Geçerli bir e-posta girin.").max(254)),
  phone: z.preprocess(blankToNull, z.string().max(40, "Telefon en fazla 40 karakter.").regex(/^[0-9+()\-\s.]{5,40}$/, "Telefonda yalnızca rakam, boşluk, +, -, ( ) kullanın.").nullable()),
  etsyShopName: z.preprocess(trimmed, z.string({ error: "Etsy mağaza adı gerekli." }).min(2, "Etsy mağaza adı en az 2 karakter.").max(120, "Mağaza adı en fazla 120 karakter.")),
  etsyShopUrl: shopUrl,
  products: z.preprocess(blankToNull, z.string().max(1000, "En fazla 1000 karakter.").nullable()),
  monthlyOrders: z.preprocess(blankToNull, z.enum(MONTHLY_ORDER_OPTIONS, { error: "Listeden seçin." }).nullable()),
  message: z.preprocess(blankToNull, z.string().max(2000, "En fazla 2000 karakter.").nullable()),
  consent: z.preprocess((v) => v === "on" || v === true, z.literal(true, { error: "Başvurunuzu değerlendirmemiz için onay kutusunu işaretleyin." })),
});
export type ApplicationInput = z.infer<typeof applicationSchema>;

/** Portal "Mağaza bilgilerim" formu (müşterinin kendisi düzenler). */
export const portalShopSchema = z.object({
  contactName: z.preprocess(blankToNull, z.string().max(120, "En fazla 120 karakter.").nullable()),
  phone: z.preprocess(blankToNull, z.string().max(40, "En fazla 40 karakter.").regex(/^[0-9+()\-\s.]{5,40}$/, "Telefonda yalnızca rakam, boşluk, +, -, ( ) kullanın.").nullable()),
  etsyShopName: z.preprocess(trimmed, z.string({ error: "Etsy mağaza adı gerekli." }).min(2, "Etsy mağaza adı en az 2 karakter.").max(120, "Mağaza adı en fazla 120 karakter.")),
  etsyShopUrl: shopUrl,
});

/** Onayda açılacak müşteri kaydının önerilen alanları (sahip onay formunda değiştirebilir). */
export function clientDraftFromApplication(a: Pick<ClientApplication, "contactName" | "email" | "phone" | "etsyShopName" | "etsyShopUrl" | "products" | "monthlyOrders" | "message" | "createdAt">) {
  const lines = [
    `Başvuru: ${a.createdAt.slice(0, 10)}`,
    a.products ? `Ürünler: ${a.products}` : null,
    a.monthlyOrders ? `Aylık sipariş (beyan): ${a.monthlyOrders}` : null,
    a.message ? `Mesaj: ${a.message}` : null,
  ].filter(Boolean);
  return {
    name: a.etsyShopName.slice(0, 120),
    contactName: a.contactName,
    contactEmail: a.email,
    phone: a.phone,
    etsyShopName: a.etsyShopName,
    etsyShopUrl: a.etsyShopUrl,
    notes: lines.join("\n").slice(0, 2000),
  };
}

/** Veritabanı fonksiyonunun döndürdüğü hata kodları → kullanıcıya gösterilecek metin. */
export function applicationErrorMessage(raw: string): string {
  if (/BASVURU_TEKRAR/.test(raw)) return "Bu e-posta ile bekleyen bir başvurunuz zaten var. Değerlendirince size e-posta ile dönüş yapacağız.";
  if (/BASVURU_LIMIT/.test(raw)) return "Şu anda çok fazla başvuru var. Lütfen biraz sonra tekrar deneyin.";
  if (/MAGAZA_IZIN_YOK/.test(raw)) return "Bu hesap mağaza açmaya yetkili değil. Yöneticiden davet isteyin.";
  if (/BASVURU_MAGAZA_YOK/.test(raw)) return "Bu hizmet için şu an başvuru alınmıyor.";
  return "Başvuru kaydedilemedi. Lütfen daha sonra tekrar deneyin.";
}

// ───────────────────────────── Portal karşılama adımları ─────────────────────────────

export interface OnboardingInput {
  etsyShopName: string | null;
  contactName: string | null;
  priceCount: number;
  orderCount: number;
  earningCount: number;
}

export interface OnboardingStep {
  key: "shop" | "prices" | "orders" | "earnings";
  title: string;
  body: string;
  href: string;
  cta: string;
  done: boolean;
  optional?: boolean;
}

export function onboardingSteps(i: OnboardingInput): OnboardingStep[] {
  return [
    {
      key: "shop",
      title: "Mağaza bilgilerinizi tanımlayın",
      body: "Etsy mağaza adınızı, mağaza linkinizi ve size ulaşabileceğimiz telefonu girin. Siparişlerinizi bu mağazayla eşleştiririz.",
      href: "/portal/magaza",
      cta: "Mağaza bilgilerim",
      done: Boolean(i.etsyShopName && i.contactName),
    },
    {
      key: "prices",
      title: "Fiyat listenize bakın",
      body: "Her ürün ve boy için ödeyeceğiniz tutar burada. Sipariş verirken toplam tutar otomatik hesaplanır.",
      href: "/portal/prices",
      cta: "Fiyat listesi",
      // Bakıldığını ölçemeyiz: ilk sipariş verildiğinde fiyat listesi de görülmüş sayılır.
      done: i.orderCount > 0,
    },
    {
      key: "orders",
      title: "İlk siparişinizi gönderin",
      body: "Etsy'den indirdiğiniz sipariş dosyasını yükleyin ya da tek sipariş formunu doldurun. Durumunu buradan takip edersiniz.",
      href: "/portal/orders",
      cta: "Sipariş yükle",
      done: i.orderCount > 0,
    },
    {
      key: "earnings",
      title: "Aylık kazancınızı girin (isteğe bağlı)",
      body: "Etsy'deki aylık satış, ücret ve reklam rakamlarınızı girerseniz net kazancınızı birlikte izleriz.",
      href: "/portal/earnings",
      cta: "Kazanç gir",
      done: i.earningCount > 0,
      optional: true,
    },
  ];
}
