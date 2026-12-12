import Link from "next/link";
import { Sidebar } from "@/components/shell/sidebar";
import { logoutAction } from "@/app/actions/auth";
import { switchShopAction } from "@/app/actions/shops";
import { requireUser } from "@/lib/auth/session";
import { isPlatformAdmin, pendingApplicationCount } from "@/lib/services/applications";
import { getActiveShop, listShops } from "@/lib/data/shops";
import { hiddenNavFor } from "@/lib/domain/shops";
import { getMemberAccess } from "@/lib/auth/access";
import { isPathAllowed } from "@/lib/domain/access";
import { NAV } from "@/components/shell/nav";
import { SectionTabs } from "@/components/shell/section-tabs";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const [shops, active, access, platformAdmin] = await Promise.all([listShops(), getActiveShop(), getMemberAccess(), isPlatformAdmin()]);
  // Menüde yalnızca iş modeline uyan ve üyenin yetkili olduğu modüller görünür; Tüm mağazalar yalnızca platform yöneticisine.
  const hidden = [
    ...hiddenNavFor(active.businessType),
    ...NAV.filter((n) => !isPathAllowed(access, n.href)).map((n) => n.href),
    ...(platformAdmin ? [] : ["/platform"]),
  ];
  const badges: Record<string, number> = {};
  if (!hidden.includes("/admin/basvurular")) {
    // Migration henüz uygulanmadıysa rozet gösterilmez (sayı 0).
    const pending = await pendingApplicationCount();
    if (pending) badges["/admin/basvurular"] = pending;
  }
  return (
    <div className="flex min-h-screen">
      <Sidebar
        userLabel={user.label}
        mode={user.mode}
        logout={logoutAction}
        shops={shops.map((s) => ({ id: s.id, name: s.name, businessType: s.businessType, own: s.own !== false }))}
        activeShopId={active.id}
        hiddenNav={hidden}
        switchShop={switchShopAction}
        badges={badges}
      />
      <main className="min-w-0 flex-1 px-8 py-8">
        {active.own === false && (
          <div data-testid="support-banner" className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#efd9a7] bg-[#fbf0d9] px-4 py-2 text-sm text-[#7a5300]">
            <span>
              <b>Müşteri mağazası: {active.name}</b> · Platform yöneticisi olarak sahip yetkisiyle çalışıyorsunuz. Yaptığınız her işlem kayda geçer.
            </span>
            <Link href="/platform" className="font-medium text-teal hover:underline">
              Tüm mağazalar →
            </Link>
          </div>
        )}
        <SectionTabs businessType={active.businessType} hidden={hidden} badges={badges} />
        {children}
      </main>
    </div>
  );
}
