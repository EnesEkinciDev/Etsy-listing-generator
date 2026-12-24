import "server-only";
import { inviteOrFindUser } from "@/lib/auth/invite";
import type { InviteResult } from "@/lib/domain/account-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Bir müşteri kaydına portal girişi verir: e-postaya davet gönderir (hesap yoksa)
 * ya da var olan hesabı bağlar. Ekip üyesi e-postaları reddedilir (müşteri ve ekip
 * hesapları ayrı tutulur). Yalnızca sahip çağırır (RLS: client_users insert = OWNER).
 */
export async function grantPortalAccess(clientId: string, workspaceId: string, email: string): Promise<{ userId: string } & InviteResult> {
  const user = await inviteOrFindUser(email);
  const sb = await createSupabaseServerClient();
  const member = await sb.from("workspace_members").select("user_id").eq("user_id", user.userId).limit(1);
  if (member.data?.length) throw new Error("Bu e-posta bir ekip üyesine ait. Müşteri girişi için ayrı bir e-posta kullanın.");
  const { error } = await sb.from("client_users").upsert({ client_id: clientId, user_id: user.userId, workspace_id: workspaceId, email }, { onConflict: "client_id,user_id" });
  if (error) throw new Error(`Portal erişimi kaydedilemedi: ${error.message}`);
  return user;
}

/**
 * Mağazaya bağlamadan davet: kişi giriş yapınca kendi mağazasını (ve kendi Etsy/API
 * anahtarlarını) kurar. platform_accounts'a yalnızca platform yöneticisi yazabilir (RLS).
 */
export async function grantStudioAccess(email: string, opts: { isAdmin?: boolean; invitedBy: string }): Promise<{ userId: string } & InviteResult> {
  const user = await inviteOrFindUser(email);
  if (user.userId === opts.invitedBy) throw new Error("Kendinizi davet edemezsiniz.");
  const sb = await createSupabaseServerClient();
  // is_admin yalnızca verilirken yazılır: yeniden davet, var olan ana panel yetkisini sessizce kaldırmaz.
  const { error } = await sb
    .from("platform_accounts")
    .upsert({ user_id: user.userId, email, ...(opts.isAdmin ? { is_admin: true } : {}), invited_by: opts.invitedBy }, { onConflict: "user_id" });
  if (error) throw new Error(`Hesap izni kaydedilemedi (yalnızca platform yöneticisi davet edebilir): ${error.message}`);
  return user;
}
