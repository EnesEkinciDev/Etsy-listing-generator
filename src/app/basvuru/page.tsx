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
      <main className="flex-1 px-5 py-12">
        <div className="mx-auto w-full max-w-2xl">
          <h1 className="text-4xl font-medium">Hesap başvurusu</h1>
          <p className="mt-2 text-sm text-muted">
            Etsy&apos;de sattığınız 3D figürleri bize ürettirebilir ya da kendi mağazanızı Craftspire ile yönetebilirsiniz. Formu doldurun; başvurunuzu inceleyip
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
            <ApplicationForm initialKind={tur === "magaza" ? "STUDIO_USER" : "PRODUCTION_CLIENT"} />
          </div>
          <p className="mt-6 border-t border-line pt-4 text-sm">
            Zaten hesabınız var mı?{" "}
            <Link className="text-teal underline" href="/login">
              Giriş yapın
            </Link>
          </p>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
