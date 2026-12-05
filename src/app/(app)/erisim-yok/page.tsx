import { Card, EmptyState, LinkButton } from "@/components/ui";
import { getMemberAccess } from "@/lib/auth/access";
import { landingPath } from "@/lib/domain/access";

export const metadata = { title: "Erişim yok" };

export default async function NoAccessPage() {
  const access = await getMemberAccess().catch(() => null);
  const home = landingPath(access);
  return (
    <Card className="max-w-xl">
      <EmptyState
        title="Bu bölüm için yetkiniz yok"
        action={home !== "/erisim-yok" ? <LinkButton href={home}>İzinli olduğunuz bölüme git</LinkButton> : undefined}
      >
        Bu mağazada size bu modül atanmamış. Erişim gerekiyorsa mağaza sahibinden Yönetim ekranında yetki istemeniz yeterli.
      </EmptyState>
    </Card>
  );
}
