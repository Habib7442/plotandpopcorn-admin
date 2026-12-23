"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAdminForAction } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { userMessage } from "@/lib/errors";
import { adminOrigin } from "@/lib/origin";
import { formValues, zodFieldErrors, type FormState } from "@/lib/form";

const PATH = "/admin/settings/users";
const NOT_ADMIN: FormState = { status: "error", message: "Only admins can manage users." };

const role = z.enum(["admin", "editor"], { message: "Choose a role" });

const inviteSchema = z.object({
  email: z.email("Enter a valid email address"),
  display_name: z.string().trim().min(1, "Enter a display name").max(80, "Use at most 80 characters"),
  role,
});

// PRD 8.21: Invite user (email, display name, role).
export async function inviteUser(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await getAdminForAction();
  if (!admin) return NOT_ADMIN;

  const values = formValues(formData, ["email", "display_name", "role"]);
  const parsed = inviteSchema.safeParse({ ...values, email: values.email?.trim() });
  if (!parsed.success) {
    return { status: "error", message: "Please fix the errors below.", fieldErrors: zodFieldErrors(parsed.error), values };
  }

  const service = createServiceClient();
  if (!service) {
    return { status: "error", message: "Inviting needs SUPABASE_SERVICE_ROLE_KEY on the server.", values };
  }

  // 1. Create the auth user and send the invite email (needs the auth admin API).
  // The link comes back to /admin/auth/confirm: as ?token_hash=... with our
  // template (supabase/templates/invite.html), or with the session in the URL
  // fragment with Supabase's default email (the confirm route hands that to
  // /admin/auth/callback). redirectTo must match the project's Redirect URLs.
  const { data: invited, error: inviteError } = await service.auth.admin.inviteUserByEmail(parsed.data.email, {
    data: { display_name: parsed.data.display_name },
    redirectTo: `${await adminOrigin()}/admin/auth/confirm?next=/admin/set-password`,
  });
  if (inviteError || !invited.user) {
    const exists = inviteError?.code === "email_exists" || /already/i.test(inviteError?.message ?? "");
    return {
      status: "error",
      message: exists ? "A user with this email already exists." : "Couldn't send the invite. Try again.",
      fieldErrors: exists ? { email: "A user with this email already exists" } : undefined,
      values,
    };
  }

  // 2. Create the profile with the admin's own session, so RLS and the audit log apply.
  const supabase = await createClient();
  const { error: profileError } = await supabase.from("profiles").insert({
    id: invited.user.id,
    display_name: parsed.data.display_name,
    role: parsed.data.role,
  });
  if (profileError) {
    // Don't leave an auth user without a profile behind.
    await service.auth.admin.deleteUser(invited.user.id);
    return { status: "error", message: userMessage(profileError), values };
  }

  await supabase.rpc("log_event", {
    p_action: "user_invited",
    p_entity_type: "profiles",
    p_entity_id: invited.user.id,
    p_summary: `Invited ${parsed.data.display_name} as ${parsed.data.role}`,
  });

  revalidatePath(PATH);
  return {
    status: "success",
    message: `Invite sent to ${parsed.data.email}. They choose a password from the email link.`,
  };
}

const roleSchema = z.object({ user_id: z.uuid(), role });

// PRD 8.21: Change role. The database refuses to demote the last active admin.
export async function changeRole(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await getAdminForAction();
  if (!admin) return NOT_ADMIN;

  const parsed = roleSchema.safeParse({ user_id: formData.get("user_id"), role: formData.get("role") });
  if (!parsed.success) return { status: "error", message: "Choose a role." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .update({ role: parsed.data.role })
    .eq("id", parsed.data.user_id)
    .select("display_name")
    .single();
  if (error) return { status: "error", message: userMessage(error) };

  await supabase.rpc("log_event", {
    p_action: "role_changed",
    p_entity_type: "profiles",
    p_entity_id: parsed.data.user_id,
    p_summary: `Changed ${data.display_name}'s role to ${parsed.data.role}`,
  });

  revalidatePath(PATH);
  return { status: "success", message: `${data.display_name} is now ${parsed.data.role === "admin" ? "an admin" : "an editor"}.` };
}

const activeSchema = z.object({ user_id: z.uuid(), is_active: z.enum(["true", "false"]) });

// PRD 8.21: Deactivate / Reactivate. Deactivated users are signed out on their
// next request (proxy) and lose all access through RLS (is_staff()).
export async function setActive(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await getAdminForAction();
  if (!admin) return NOT_ADMIN;

  const parsed = activeSchema.safeParse({ user_id: formData.get("user_id"), is_active: formData.get("is_active") });
  if (!parsed.success) return { status: "error", message: "Something went wrong. Reload the page and try again." };

  const isActive = parsed.data.is_active === "true";
  if (!isActive && parsed.data.user_id === admin.id) {
    return { status: "error", message: "You can't deactivate your own account." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .update({ is_active: isActive })
    .eq("id", parsed.data.user_id)
    .select("display_name")
    .single();
  if (error) return { status: "error", message: userMessage(error) };

  await supabase.rpc("log_event", {
    p_action: isActive ? "user_reactivated" : "user_deactivated",
    p_entity_type: "profiles",
    p_entity_id: parsed.data.user_id,
    p_summary: `${isActive ? "Reactivated" : "Deactivated"} ${data.display_name}`,
  });

  revalidatePath(PATH);
  return { status: "success", message: `${data.display_name} is ${isActive ? "active again" : "deactivated"}.` };
}
