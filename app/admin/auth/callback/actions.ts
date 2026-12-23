"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { safeAdminPath } from "@/lib/auth";

const schema = z.object({
  accessToken: z.string().min(20).max(8192),
  refreshToken: z.string().min(1).max(1024),
});

export type EmailLinkResult =
  | { ok: true; next: string }
  | { ok: false; reason: "invalid" | "error" };

/**
 * Signs the user in from the tokens in an email link's URL fragment.
 * setSession checks the access token with Supabase Auth before it is saved,
 * so a made-up token is refused. The session goes into the auth cookies.
 */
export async function completeEmailLink(accessToken: string, refreshToken: string, next: string): Promise<EmailLinkResult> {
  const parsed = schema.safeParse({ accessToken, refreshToken });
  if (!parsed.success) return { ok: false, reason: "invalid" };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.setSession({
    access_token: parsed.data.accessToken,
    refresh_token: parsed.data.refreshToken,
  });
  if (error || !data.session) {
    console.error("[admin] email link session failed:", error?.message ?? "no session");
    // A 4xx from Supabase Auth (or a token setSession rejects locally, which
    // has no status) means the link itself is bad. Anything else, such as a
    // network error or a 5xx, is a general failure worth retrying.
    const status = error?.status;
    const invalid = !error || status === undefined || (status >= 400 && status < 500);
    return { ok: false, reason: invalid ? "invalid" : "error" };
  }
  return { ok: true, next: safeAdminPath(next, "/admin/set-password") };
}
