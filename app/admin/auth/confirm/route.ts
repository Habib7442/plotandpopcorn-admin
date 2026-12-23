import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeAdminPath } from "@/lib/auth";

// Invite and password-reset links land here. Three link formats are accepted:
//  - ?token_hash=...&type=invite|recovery  from our custom templates
//    (supabase/templates/*.html, needs custom SMTP on the hosted free plan)
//  - ?code=...  from Supabase's default email, after its /verify step, for
//    password resets started in this app (PKCE flow)
//  - #access_token=...&refresh_token=...  from Supabase's default invite email
//    (admin invites can't use PKCE). The fragment never reaches the server, so
//    we redirect to /admin/auth/callback; browsers keep the fragment across the
//    redirect and that page hands the tokens to a server action.
// Either way the user is signed in on the server, then sent to choose a password.

const ALLOWED: EmailOtpType[] = ["invite", "recovery"];

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");
  const next = safeAdminPath(searchParams.get("next"), "/admin/set-password");

  const supabase = await createClient();

  if (tokenHash && type && ALLOWED.includes(type)) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(new URL(next, request.url));
    console.error("[admin] email link verification failed:", error.message);
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, request.url));
    console.error("[admin] email link code exchange failed:", error.message);
  } else if (!searchParams.has("error")) {
    const callback = new URL("/admin/auth/callback", request.url);
    callback.searchParams.set("next", next);
    return NextResponse.redirect(callback);
  }

  return NextResponse.redirect(new URL("/admin/login?error=link", request.url));
}
