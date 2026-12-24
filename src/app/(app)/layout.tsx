import { Sidebar } from "@/components/shell/sidebar";
import { logoutAction } from "@/app/actions/auth";
import { switchShopAction } from "@/app/actions/shops";
import { requireUser } from "@/lib/auth/session";
import { isPlatformAdmin, pendingApplicationCount } from "@/lib/services/applications";
import { getActiveShop, listShops } from "@/lib/data/shops";
import { figureFirst, hiddenNavFor } from "@/lib/domain/shops";
import { getMemberAccess } from "@/lib/auth/access";
import { isPathAllowed } from "@/lib/domain/access";
import { NAV } from "@/components/shell/nav";
import { SectionTabs } from "@/components/shell/section-tabs";
import { SupportBanner } from "@/components/shell/support-banner";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const [shops, active, access, platformAdmin] = await Promise.all([listShops(), getActiveShop(), getMemberAccess(), isPlatformAdmin()]);
  // Menüde yalnızca iş modeline uyan ve üyenin yetkili olduğu modüller görünür. Ana panel bölümü yalnızca yetkili e-postaya.
  const hidden = [
    ...hiddenNavFor(active.businessType),
    ...NAV.filter((n) => !isPathAllowed(access, n.href)).map((n) => n.href),
  ];
  const badges: Record<string, number> = {};
  if (!hidden.includes("/admin/basvurular")) {
    // Migration henüz uygulanmadıysa rozet gösterilmez (sayı 0).
    const pending = await pendingApplicationCount();
    if (pending) badges["/admin/basvurular"] = pending;
  }
  // Ana panel yetkilisinde Başvurular ajans menüsündedir; mağaza ayarlarında ikinci kez gösterilmez.
  if (platformAdmin) hidden.push("/admin/basvurular");
  return (
    <div className="flex min-h-screen">
      <Sidebar
        userLabel={user.label}
        mode={user.mode}
        logout={logoutAction}
        shops={figureFirst(shops).map((s) => ({ id: s.id, name: s.name, businessType: s.businessType, own: s.own !== false }))}
        activeShopId={active.id}
        hiddenNav={hidden}
        switchShop={switchShopAction}
        badges={badges}
        agency={platformAdmin}
      />
      <main className="min-w-0 flex-1 px-8 py-8">
        {active.own === false && <SupportBanner shopName={active.name} />}
        <SectionTabs businessType={active.businessType} hidden={hidden} badges={badges} agency={platformAdmin} />
        {children}
      </main>
    </div>
  );
}
