"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/lib/form";

const schema = z.object({ email: z.email("Enter a valid email address") });

export async function requestPasswordReset(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "").trim();
  const parsed = schema.safeParse({ email });
  if (!parsed.success) {
    return { status: "error", message: "Please fix the errors below.", fieldErrors: { email: parsed.error.issues[0].message }, values: { email } };
  }

  const supabase = await createClient();
  // The recovery email template links to /admin/auth/confirm (supabase/templates/recovery.html).
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email);
  if (error && error.status === 429) {
    return { status: "error", message: "Too many requests. Wait a few minutes and try again.", values: { email } };
  }
  if (error) console.error("[admin] password reset request failed:", error.message);

  // Same answer whether or not the email has an account, so the form can't be used to find accounts.
  return { status: "success", message: "If that email has an admin account, we've sent a link to reset the password. Check your inbox." };
}
