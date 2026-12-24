import { PublicFooter, PublicHeader } from "@/components/public/public-shell";
import Link from "next/link";
import { ApplicationForm } from "./application-form";

export const metadata = { title: "Hesap başvurusu" };

/**
 * Herkese açık müşteri başvurusu. Oturum gerektirmez ve hesap açmaz: başvuru
 * mağaza sahibinin onayına düşer. Onaylanırsa başvuran e-postasına portal daveti gelir.
 */
export default async function ApplyPage({ searchParams }: PageProps<"/basvuru">) {
  const { tur } = await searchParams;
  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <main className="flex-1 py-14 lg:py-24">
        <div className="mx-auto grid w-full max-w-[84rem] gap-12 px-5 sm:px-10 lg:grid-cols-[1fr_1.35fr] lg:gap-20">
          <div>
            <h1 className="text-balance text-5xl leading-[1.08] sm:text-6xl">Hesap başvurusu</h1>
            <p className="mt-6 max-w-md text-lg leading-relaxed text-muted">
              Etsy&apos;de sattığınız 3D figürleri bize ürettirebilir ya da kendi mağazanızı Craftspire ile yönetebilirsiniz. Formu doldurun;
              başvurunuzu inceleyip onaylarsak e-postanıza davet gelir.
            </p>
            <ol className="mt-10 max-w-md">
              {["Formu gönderin", "Başvurunuzu inceleyelim", "Onayda davet e-postanıza gelsin"].map((t, i) => (
                <li key={t} className="flex items-baseline gap-5 border-t border-line py-4 last:border-b">
                  <span className="font-serif text-2xl">{i + 1}</span>
                  {t}
                </li>
              ))}
            </ol>
          </div>
          <div>
            <div className="border border-line bg-white p-6 sm:p-10">
              <ApplicationForm initialKind={tur === "magaza" ? "STUDIO_USER" : "PRODUCTION_CLIENT"} />
            </div>
            <p className="mt-6 text-sm">
              Zaten hesabınız var mı?{" "}
              <Link className="text-teal underline" href="/login">
                Giriş yapın
              </Link>
            </p>
          </div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
