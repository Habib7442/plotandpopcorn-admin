"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { safeAdminPath } from "@/lib/auth";
import type { FormState } from "@/lib/form";

const schema = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
});

function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!domain) return "an invalid email";
  return `${user.slice(0, 1)}***@${domain}`;
}

async function logFailedSignIn(email: string) {
  const service = createServiceClient();
  if (!service) return;
  const { error } = await service.rpc("log_failed_sign_in", { p_masked_email: maskEmail(email) });
  if (error) console.error("[admin] could not log failed sign-in:", error.message);
}

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "").trim();
  const next = safeAdminPath(formData.get("next"));

  const parsed = schema.safeParse({ email, password: formData.get("password") });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { status: "error", message: "Please fix the errors below.", fieldErrors, values: { email } };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error || !data.user) {
    if (error?.status === 429) {
      return { status: "error", message: "Too many sign-in attempts. Wait a few minutes and try again.", values: { email } };
    }
    await logFailedSignIn(parsed.data.email);
    return { status: "error", message: "Email or password is incorrect", values: { email } };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_active")
    .eq("id", data.user.id)
    .maybeSingle();

  if (!profile?.is_active) {
    await supabase.auth.signOut();
    return {
      status: "error",
      message: "This account doesn't have access to the admin. Ask an admin to check your account.",
      values: { email },
    };
  }

  redirect(next);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/admin/login?signed_out=1");
}
