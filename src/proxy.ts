import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { applyRemember, REMEMBER_COOKIE, rememberFromCookie } from "@/lib/auth/remember";
import { isModuleKey, isPathAllowed, isPermissionKey, landingPath, pickActiveWorkspace, requirementFor, type Role } from "@/lib/domain/access";
import type { BusinessType } from "@/lib/domain/shops";

/**
 * İyimser oturum kontrolü (Next.js 16 Proxy). Asıl yetkilendirme her sayfada ve
 * Server Action'da requireUser() ile yapılır; burası yalnızca yönlendirme ve
 * Supabase oturum çerezini yenileme içindir.
 *
 * Ekip yetkileri: oturumlu her istekte (sayfa, RSC gezinmesi, API) üyenin etkin
 * mağazadaki modül yetkisine bakılır; yetkisiz yollar /erisim-yok'a gider.
 * Server Action'lar ayrıca kendi içinde requireModule() ile korunur.
 */
/** Oturumsuz ziyaretçinin "/" adresinde gördüğü ajans tanıtım sayfası (adres çubuğu "/" kalır). */
const LANDING_PATH = "/tanitim";
const PUBLIC_PATHS = [LANDING_PATH, "/login", "/api/health", "/auth/confirm", "/basvuru"];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return NextResponse.next();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (url && anon) {
    let response = NextResponse.next({ request });
    const remember = rememberFromCookie(request.cookies.get(REMEMBER_COOKIE)?.value);
    const supabase = createServerClient(url, anon, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          for (const { name, value } of list) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of list) response.cookies.set(name, value, applyRemember(options, remember));
        },
      },
    });
    const { data } = await supabase.auth.getUser();
    if (!data.user && pathname === "/") return NextResponse.rewrite(new URL(LANDING_PATH, request.url));
    if (!data.user) return NextResponse.redirect(new URL("/login", request.url));

    const req = requirementFor(pathname);
    if (req.kind === "open" || req.kind === "portal") return response;

    const withCookies = (r: NextResponse) => {
      for (const c of response.cookies.getAll()) r.cookies.set(c);
      return r;
    };
    const q = (cols: string) => supabase.from("workspace_members").select(`workspace_id, role, modules, workspaces(*)${cols}`).eq("user_id", data.user.id);
    let members = await q(", permissions");
    // Yetki migration'ı yoksa özel yetkiler boş sayılır.
    if (members.error && /permissions/.test(members.error.message)) members = await q("");
    // Ekip migration'ı henüz uygulanmadıysa (modules sütunu yok) eski davranış sürer.
    if (members.error) return response;
    type MemberRow = { workspace_id: string; role: Role; modules: unknown; permissions?: unknown; workspaces: { created_at?: string; business_type?: BusinessType } | null };
    const rows = ((members.data ?? []) as unknown as MemberRow[]).map((m) => ({
      workspaceId: m.workspace_id,
      role: m.role,
      modules: Array.isArray(m.modules) ? (m.modules as string[]).filter(isModuleKey) : null,
      permissions: Array.isArray(m.permissions) ? (m.permissions as string[]).filter(isPermissionKey) : [],
      businessType: m.workspaces?.business_type,
      createdAt: String(m.workspaces?.created_at ?? ""),
    }));
    if (rows.length === 0) {
      const portal = await supabase.from("client_users").select("client_id").limit(1);
      if (!portal.error && (portal.data ?? []).length > 0) return withCookies(NextResponse.redirect(new URL("/portal", request.url)));
      return response; // ilk kurulum: mağaza listShops() içinde oluşturulur
    }
    const cookieShop = request.cookies.get("vf_shop")?.value;
    const active = pickActiveWorkspace(rows, cookieShop, process.env.SUPABASE_WORKSPACE_ID || undefined);
    const foreignShop = Boolean(cookieShop && !rows.some((r) => r.workspaceId === cookieShop));
    if (foreignShop || !isPathAllowed(active, pathname)) {
      // Üyesi olmadığı mağaza seçili ya da üyeliği bu yolu kapsamıyor: ana panel yetkisi varsa
      // sahip yetkisiyle her modül açıktır (RLS aynı kuralı uygular).
      const pa = await supabase.from("platform_accounts").select("is_admin").eq("user_id", data.user.id).maybeSingle();
      if (!pa.error && pa.data?.is_admin) return response;
    }
    if (isPathAllowed(active, pathname)) return response;
    if (pathname.startsWith("/api/") || request.headers.has("next-action")) {
      return withCookies(NextResponse.json({ error: "Bu modül için yetkiniz yok." }, { status: 403 }));
    }
    const target = pathname === "/" ? landingPath(active) : "/erisim-yok";
    return withCookies(NextResponse.redirect(new URL(target, request.url)));
  }

  // Yerel mod: çerez varlığı kontrolü (imza doğrulaması sunucu tarafında yapılır).
  if (!request.cookies.get("vf_session")) {
    if (pathname === "/") return NextResponse.rewrite(new URL(LANDING_PATH, request.url));
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp)$).*)"],
};
