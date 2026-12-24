import { confirmAccessLinkAction } from "@/app/actions/accounts";
import { BrandMark } from "@/components/brand/brand-mark";
import { Button } from "@/components/ui";

export const metadata = { title: "Şifre belirle", referrer: "same-origin" as const };

/** Yöneticinin ilettiği bağlantının açıldığı sayfa. Bağlantı ancak düğmeye basılınca kullanılır. */
export default async function AccessLinkPage({ searchParams }: PageProps<"/login/baglanti">) {
  const q = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center bg-charcoal px-4">
      <div className="w-full max-w-sm rounded-lg bg-ivory p-8 sm:p-10">
        <div className="mb-6">
          <BrandMark />
        </div>
        <p className="mb-6 text-sm">Hesabınızı açıp şifrenizi belirlemek için devam edin. Bağlantı yalnızca bir kez kullanılabilir.</p>
        <form action={confirmAccessLinkAction}>
          <input type="hidden" name="token_hash" value={typeof q.token_hash === "string" ? q.token_hash : ""} />
          <input type="hidden" name="type" value={typeof q.type === "string" ? q.type : ""} />
          <Button type="submit" className="w-full py-3">
            Devam et
          </Button>
        </form>
      </div>
    </main>
  );
}
