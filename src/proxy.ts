import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isModuleKey, isPathAllowed, landingPath, pickActiveWorkspace, requirementFor, type Role } from "@/lib/domain/access";

/**
 * İyimser oturum kontrolü (Next.js 16 Proxy). Asıl yetkilendirme her sayfada ve
 * Server Action'da requireUser() ile yapılır; burası yalnızca yönlendirme ve
 * Supabase oturum çerezini yenileme içindir.
 *
 * Ekip yetkileri: oturumlu her istekte (sayfa, RSC gezinmesi, API) üyenin etkin
 * mağazadaki modül yetkisine bakılır; yetkisiz yollar /erisim-yok'a gider.
 * Server Action'lar ayrıca kendi içinde requireModule() ile korunur.
 */
const PUBLIC_PATHS = ["/login", "/api/health", "/auth/confirm"];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return NextResponse.next();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (url && anon) {
    let response = NextResponse.next({ request });
    const supabase = createServerClient(url, anon, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          for (const { name, value } of list) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of list) response.cookies.set(name, value, options);
        },
      },
    });
    const { data } = await supabase.auth.getUser();
    if (!data.user) return NextResponse.redirect(new URL("/login", request.url));

    const req = requirementFor(pathname);
    if (req.kind === "open" || req.kind === "portal") return response;

    const withCookies = (r: NextResponse) => {
      for (const c of response.cookies.getAll()) r.cookies.set(c);
      return r;
    };
    const members = await supabase.from("workspace_members").select("workspace_id, role, modules, workspaces(created_at)").eq("user_id", data.user.id);
    // Ekip migration'ı henüz uygulanmadıysa (modules sütunu yok) eski davranış sürer.
    if (members.error) return response;
    const rows = (members.data ?? []).map((m) => ({
      workspaceId: m.workspace_id as string,
      role: m.role as Role,
      modules: Array.isArray(m.modules) ? (m.modules as string[]).filter(isModuleKey) : null,
      createdAt: String((m.workspaces as { created_at?: string } | null)?.created_at ?? ""),
    }));
    if (rows.length === 0) {
      const portal = await supabase.from("client_users").select("client_id").limit(1);
      if (!portal.error && (portal.data ?? []).length > 0) return withCookies(NextResponse.redirect(new URL("/portal", request.url)));
      return response; // ilk kurulum: mağaza listShops() içinde oluşturulur
    }
    const active = pickActiveWorkspace(rows, request.cookies.get("vf_shop")?.value, process.env.SUPABASE_WORKSPACE_ID || undefined);
    if (isPathAllowed(active, pathname)) return response;
    if (pathname.startsWith("/api/") || request.headers.has("next-action")) {
      return withCookies(NextResponse.json({ error: "Bu modül için yetkiniz yok." }, { status: 403 }));
    }
    const target = pathname === "/" ? landingPath(active) : "/erisim-yok";
    return withCookies(NextResponse.redirect(new URL(target, request.url)));
  }

  // Yerel mod: çerez varlığı kontrolü (imza doğrulaması sunucu tarafında yapılır).
  if (!request.cookies.get("vf_session")) return NextResponse.redirect(new URL("/login", request.url));
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp)$).*)"],
};
