import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeAdminPath } from "@/lib/auth";

// Invite and password-reset links land here (see supabase/templates/*.html).
// The token hash is verified on the server, which signs the user in, then the
// user is sent to choose a password.

const ALLOWED: EmailOtpType[] = ["invite", "recovery"];

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = safeAdminPath(searchParams.get("next"), "/admin/set-password");

  if (tokenHash && type && ALLOWED.includes(type)) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) {
      return NextResponse.redirect(new URL(next, request.url));
    }
    console.error("[admin] email link verification failed:", error.message);
  }

  return NextResponse.redirect(new URL("/admin/login?error=link", request.url));
}
