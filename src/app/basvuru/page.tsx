import Link from "next/link";
import { ApplicationForm } from "./application-form";

export const metadata = { title: "Hesap başvurusu" };

/**
 * Herkese açık müşteri başvurusu. Oturum gerektirmez ve hesap açmaz: başvuru
 * mağaza sahibinin onayına düşer. Onaylanırsa başvuran e-postasına portal daveti gelir.
 */
export default function ApplyPage() {
  return (
    <main className="min-h-screen bg-charcoal px-4 py-10">
      <div className="mx-auto w-full max-w-2xl rounded-lg bg-ivory p-8 shadow-xl">
        <p className="font-serif text-3xl">Vesper Fern</p>
        <p className="mb-6 text-[11px] uppercase tracking-[0.2em] text-gold">Studio OS · Hesap başvurusu</p>
        <h1 className="text-2xl font-semibold">Hesap başvurusu</h1>
        <p className="mt-2 text-sm text-muted">
          Studio OS ile kendi Etsy mağazanızı yönetebilir ya da siparişlerinizi bize ürettirebilirsiniz. Formu doldurun; başvurunuzu inceleyip
          onaylarsak e-postanıza davet gelir.
        </p>
        <ol className="mt-4 grid gap-2 text-sm sm:grid-cols-3">
          {["Formu gönderin", "Başvurunuzu inceleyelim", "Onayda davet e-postanıza gelsin"].map((t, i) => (
            <li key={t} className="rounded-md border border-line bg-white px-3 py-2">
              <span className="mr-1 font-semibold text-teal">{i + 1}.</span>
              {t}
            </li>
          ))}
        </ol>
        <div className="mt-6">
          <ApplicationForm />
        </div>
        <p className="mt-6 border-t border-line pt-4 text-sm">
          Zaten hesabınız var mı?{" "}
          <Link className="text-teal underline" href="/login">
            Giriş yapın
          </Link>
        </p>
      </div>
    </main>
  );
}
