import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

// PRD 6: refresh the Supabase session on every /admin request and send anyone
// without a valid session, or with an inactive profile, to the login page.

const PUBLIC_PATHS = ["/admin/login", "/admin/forgot-password", "/admin/auth/confirm", "/admin/auth/callback"];

function isPublic(pathname: string) {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
          for (const [key, value] of Object.entries(headers ?? {})) response.headers.set(key, value);
        },
      },
    },
  );

  // Redirects must carry any refreshed or cleared session cookies.
  const redirectTo = (path: string) => {
    const redirect = NextResponse.redirect(new URL(path, request.url));
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  };

  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  const { pathname, search } = request.nextUrl;

  if (!userId) {
    if (isPublic(pathname)) return response;
    const next = encodeURIComponent(pathname + search);
    return redirectTo(`/admin/login?next=${next}`);
  }

  if (pathname === "/admin/login") return redirectTo("/admin");
  if (isPublic(pathname)) return response;

  // Deactivated or profile-less users are signed out (PRD 6, Deactivation).
  const { data: profile } = await supabase
    .from("profiles")
    .select("is_active")
    .eq("id", userId)
    .maybeSingle();

  if (!profile?.is_active) {
    await supabase.auth.signOut();
    return redirectTo("/admin/login?error=inactive");
  }

  return response;
}

export const config = {
  matcher: ["/admin/:path*"],
};
