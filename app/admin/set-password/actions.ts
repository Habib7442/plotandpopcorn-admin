"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { zodFieldErrors, type FormState } from "@/lib/form";

const schema = z
  .object({
    password: z.string().min(12, "Use at least 12 characters").max(128, "Use at most 128 characters"),
    password_confirm: z.string(),
  })
  .refine((v) => v.password === v.password_confirm, {
    path: ["password_confirm"],
    message: "The two passwords don't match",
  });

export async function setPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireStaff();

  const parsed = schema.safeParse({
    password: formData.get("password"),
    password_confirm: formData.get("password_confirm"),
  });
  if (!parsed.success) {
    return { status: "error", message: "Please fix the errors below.", fieldErrors: zodFieldErrors(parsed.error) };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    const weak = error.code === "weak_password" || error.code === "same_password";
    return {
      status: "error",
      message: weak ? error.message : "Couldn't save the password. Open the link from your email again.",
      fieldErrors: weak ? { password: error.message } : undefined,
    };
  }

  redirect("/admin?password_saved=1");
}
