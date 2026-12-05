import Link from "next/link";
import { portalSaveEarningAction } from "@/app/actions/portal";
import { EarningFields, currentMonth } from "@/components/clients/earning-fields";
import { EarningsTable } from "@/components/clients/tables";
import { ActionForm } from "@/components/settings-forms";
import { Card, CardHeader, Notice, PageHeader } from "@/components/ui";
import { formatMonth } from "@/lib/domain/client-orders";
import { getPortal, listPortalEarnings } from "@/lib/portal";

export const metadata = { title: "Kazançlar" };

export default async function PortalEarnings({ searchParams }: PageProps<"/portal/earnings">) {
  const p = await getPortal();
  if (p.kind !== "ok") return null;
  const earnings = await listPortalEarnings(p);
  const q = (await searchParams).month;
  const month = typeof q === "string" && /^\d{4}-\d{2}$/.test(q) ? q : currentMonth();
  const existing = earnings.find((e) => e.periodMonth.startsWith(month)) ?? null;
  return (
    <div className="space-y-6">
      <PageHeader title="Kazançlar" description="Her ay için Etsy aylık hesap özetindeki rakamları girin. Bilmediğiniz alanı boş bırakın." />
      <Card>
        <CardHeader
          title={existing ? `${formatMonth(existing.periodMonth)} — düzenle` : "Ay ekle"}
          description={
            <>
              Rakamları nereden bulacağınız:{" "}
              <Link className="text-teal underline" href="/portal/guide">
                rehber
              </Link>
              . Aynı ayı tekrar kaydederseniz o ayın rakamları güncellenir.
            </>
          }
        />
        <div className="p-5">
          <ActionForm key={month} action={portalSaveEarningAction} submitLabel="Kaydet" resetOnSuccess={false} className="grid gap-4 md:grid-cols-3">
            <EarningFields team={false} defaults={existing} month={month} />
          </ActionForm>
        </div>
      </Card>
      <Notice tone="teal" title="Üretim payı">
        “Üretim payı” sütununu ekibimiz doldurur (bu ayın üretim bedeli / payı). Bir hata görürseniz notla bize bildirin.
      </Notice>
      <Card>
        <CardHeader title="Girilen aylar" />
        <EarningsTable earnings={earnings} showTeamFields />
        {earnings.length > 0 && (
          <p className="border-t border-line px-5 py-3 text-xs text-muted">
            Düzenlemek için ay seçin:{" "}
            {earnings.map((e) => (
              <Link key={e.id} className="mr-2 text-teal underline" href={`/portal/earnings?month=${e.periodMonth.slice(0, 7)}`}>
                {formatMonth(e.periodMonth)}
              </Link>
            ))}
          </p>
        )}
      </Card>
    </div>
  );
}
