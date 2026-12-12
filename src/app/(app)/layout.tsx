import { Sidebar } from "@/components/shell/sidebar";
import { logoutAction } from "@/app/actions/auth";
import { switchShopAction } from "@/app/actions/shops";
import { requireUser } from "@/lib/auth/session";
import { pendingApplicationCount } from "@/lib/services/applications";
import { getActiveShop, listShops } from "@/lib/data/shops";
import { hiddenNavFor } from "@/lib/domain/shops";
import { getMemberAccess } from "@/lib/auth/access";
import { isPathAllowed } from "@/lib/domain/access";
import { NAV } from "@/components/shell/nav";
import { SectionTabs } from "@/components/shell/section-tabs";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const [shops, active, access] = await Promise.all([listShops(), getActiveShop(), getMemberAccess()]);
  // Menüde yalnızca iş modeline uyan ve üyenin yetkili olduğu modüller görünür.
  const hidden = [...hiddenNavFor(active.businessType), ...NAV.filter((n) => !isPathAllowed(access, n.href)).map((n) => n.href)];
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
        shops={shops.map((s) => ({ id: s.id, name: s.name, businessType: s.businessType }))}
        activeShopId={active.id}
        hiddenNav={hidden}
        switchShop={switchShopAction}
        badges={badges}
      />
      <main className="min-w-0 flex-1 px-8 py-8">
        <SectionTabs businessType={active.businessType} hidden={hidden} badges={badges} />
        {children}
      </main>
    </div>
  );
}
