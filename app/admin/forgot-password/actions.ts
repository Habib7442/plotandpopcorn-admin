"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/lib/form";

const schema = z.object({ email: z.email("Enter a valid email address") });

/** The admin's own origin (localhost in development, the Vercel URL in production). */
async function adminOrigin(): Promise<string> {
  const h = await headers();
  const origin = h.get("origin");
  if (origin && /^https?:\/\/[^/]+$/.test(origin)) return origin;
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export async function requestPasswordReset(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "").trim();
  const parsed = schema.safeParse({ email });
  if (!parsed.success) {
    return { status: "error", message: "Please fix the errors below.", fieldErrors: { email: parsed.error.issues[0].message }, values: { email } };
  }

  const supabase = await createClient();
  // The link comes back to /admin/auth/confirm. With Supabase's default email it
  // arrives as ?code=... (redirectTo below); with our custom template
  // (supabase/templates/recovery.html) as ?token_hash=.... The confirm route handles both.
  // Supabase only follows redirectTo if it matches the project's Redirect URLs.
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${await adminOrigin()}/admin/auth/confirm?next=/admin/set-password`,
  });
  if (error && error.status === 429) {
    return { status: "error", message: "Too many requests. Wait a few minutes and try again.", values: { email } };
  }
  if (error) console.error("[admin] password reset request failed:", error.message);

  // Same answer whether or not the email has an account, so the form can't be used to find accounts.
  return { status: "success", message: "If that email has an admin account, we've sent a link to reset the password. Check your inbox." };
}
