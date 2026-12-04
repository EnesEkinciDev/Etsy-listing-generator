import { Sidebar } from "@/components/shell/sidebar";
import { logoutAction } from "@/app/actions/auth";
import { requireUser } from "@/lib/auth/session";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  return (
    <div className="flex min-h-screen">
      <Sidebar userLabel={user.label} mode={user.mode} logout={logoutAction} />
      <main className="min-w-0 flex-1 px-8 py-8">{children}</main>
    </div>
  );
}
