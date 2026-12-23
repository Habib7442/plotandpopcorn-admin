"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getAdminForAction } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { userMessage } from "@/lib/errors";
import { formValues, zodFieldErrors, type FormState } from "@/lib/form";

const FIELDS = ["from_path", "to_path", "code"];

const path = z
  .string()
  .trim()
  .max(300, "Use at most 300 characters")
  .refine((v) => /^\/[^/\s]/.test(v) && !/\s/.test(v), "Start with / and use a site path, for example /news/old-slug");

const schema = z
  .object({
    from_path: path,
    to_path: z.string().trim(),
    code: z.enum(["301", "410"], { message: "Choose 301 or 410" }).transform(Number),
  })
  .superRefine((v, ctx) => {
    if (v.code === 301) {
      const r = path.safeParse(v.to_path);
      if (!r.success) ctx.addIssue({ code: "custom", path: ["to_path"], message: v.to_path ? r.error.issues[0].message : "Enter where it should go" });
      else if (r.data === v.from_path) ctx.addIssue({ code: "custom", path: ["to_path"], message: "A page can't redirect to itself" });
    }
  });

/** PRD 8.19: manual add or edit (admins). No loops: the target must not redirect again. */
export async function saveRedirect(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getAdminForAction())) return { status: "error", message: "Only admins can add or edit redirects." };
  const values = formValues(formData, FIELDS);
  const id = String(formData.get("id") ?? "");
  if (id && !z.uuid().safeParse(id).success) return { status: "error", message: "Unknown redirect." };
  const parsed = schema.safeParse(values);
  if (!parsed.success) return { status: "error", message: "Please fix the errors below.", fieldErrors: zodFieldErrors(parsed.error), values };
  const row = { from_path: parsed.data.from_path, to_path: parsed.data.code === 301 ? parsed.data.to_path.trim() : null, code: parsed.data.code };

  const supabase = await createClient();
  if (row.to_path) {
    const { data: chain } = await supabase.from("redirects").select("id, to_path, code").eq("from_path", row.to_path).maybeSingle();
    if (chain && chain.id !== id) {
      return {
        status: "error",
        message: "Please fix the errors below.",
        fieldErrors: { to_path: chain.code === 410 ? "That page is marked gone (410)" : `That page already redirects to ${chain.to_path}. Point straight there.` },
        values,
      };
    }
  }
  const { data: same } = await supabase.from("redirects").select("id").eq("from_path", row.from_path).maybeSingle();
  if (same && same.id !== id) {
    return { status: "error", message: "A redirect from this path already exists.", fieldErrors: { from_path: "Already redirected" }, link: { href: `/admin/redirects/${same.id}`, label: "Open it" }, values };
  }

  if (!id) {
    const { data, error } = await supabase.from("redirects").insert(row).select("id").single();
    if (error) return { status: "error", message: userMessage(error), values };
    revalidatePath("/admin/redirects");
    redirect(`/admin/redirects/${data.id}?saved=1`);
  }
  const { data: updated, error } = await supabase.from("redirects").update(row).eq("id", id).select("id").maybeSingle();
  if (error) return { status: "error", message: userMessage(error), values };
  if (!updated) return { status: "error", message: "This redirect no longer exists.", values };
  revalidatePath("/admin/redirects");
  revalidatePath(`/admin/redirects/${id}`);
  return { status: "success", message: "Redirect saved." };
}

export async function deleteRedirect(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getAdminForAction())) return { status: "error", message: "Only admins can delete redirects." };
  const id = String(formData.get("id") ?? "");
  if (!z.uuid().safeParse(id).success) return { status: "error", message: "Unknown redirect." };
  const supabase = await createClient();
  const { data: gone, error } = await supabase.from("redirects").delete().eq("id", id).select("id").maybeSingle();
  if (error) return { status: "error", message: userMessage(error) };
  if (!gone) return { status: "error", message: "This redirect no longer exists." };
  revalidatePath("/admin/redirects");
  redirect("/admin/redirects?deleted=1");
}
