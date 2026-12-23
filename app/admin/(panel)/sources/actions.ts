"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getAdminForAction, getStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { userMessage } from "@/lib/errors";
import { formValues, zodFieldErrors, type FormState } from "@/lib/form";
import { normalizeSourceUrl, optionalHttpsUrl, SOURCE_TYPE_VALUES } from "@/lib/sources";

const FIELDS = ["url", "publisher", "page_title", "source_type", "notes", "archived_url"];

const schema = z.object({
  url: z.string().trim().min(1, "Enter the page address").max(2000, "Use at most 2,000 characters"),
  publisher: z.string().trim().min(2, "Use at least 2 characters").max(80, "Use at most 80 characters"),
  page_title: z.string().trim().max(300, "Use at most 300 characters").transform((v) => v || null),
  source_type: z.enum(SOURCE_TYPE_VALUES, { message: "Choose a source type" }),
  notes: z.string().trim().max(1000, "Use at most 1,000 characters").transform((v) => v || null),
  archived_url: optionalHttpsUrl,
});

const NOT_STAFF: FormState = { status: "error", message: "Your session has ended. Sign in again." };

/** PRD 8.15: create or edit a library source. The URL is normalised so it stays unique. */
export async function saveSource(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getStaff())) return NOT_STAFF;
  const values = formValues(formData, FIELDS);
  const id = String(formData.get("id") ?? "");

  const parsed = schema.safeParse(values);
  if (!parsed.success) {
    return { status: "error", message: "Please fix the errors below.", fieldErrors: zodFieldErrors(parsed.error), values };
  }
  const url = normalizeSourceUrl(parsed.data.url);
  if (!url) {
    return { status: "error", message: "Please fix the errors below.", fieldErrors: { url: "Enter a full https:// address" }, values };
  }

  const supabase = await createClient();
  const row = { ...parsed.data, url };

  // Same page already stored? Point to it instead of failing on the unique index.
  const { data: existing } = await supabase.from("sources").select("id, publisher").eq("url", url).maybeSingle();
  if (existing && existing.id !== id) {
    return {
      status: "error",
      message: `This page is already in the source library (${existing.publisher}).`,
      fieldErrors: { url: "Already in the library" },
      link: { href: `/admin/sources/${existing.id}`, label: "Open it" },
      values,
    };
  }

  if (!id) {
    const { data, error } = await supabase.from("sources").insert(row).select("id").single();
    if (error) return { status: "error", message: userMessage(error), values };
    revalidatePath("/admin/sources");
    redirect(`/admin/sources/${data.id}?saved=1`);
  }

  const { data: updated, error } = await supabase.from("sources").update(row).eq("id", id).select("id").maybeSingle();
  if (error) return { status: "error", message: userMessage(error), values };
  if (!updated) return { status: "error", message: "This source no longer exists, or you can't edit it.", values };
  revalidatePath("/admin/sources");
  revalidatePath(`/admin/sources/${id}`);
  return { status: "success", message: "Source saved." };
}

/** Admin only; refused while anything uses the source (FKs restrict it too). */
export async function deleteSource(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getAdminForAction())) return { status: "error", message: "Only admins can delete sources." };
  const id = String(formData.get("id") ?? "");
  if (!z.uuid().safeParse(id).success) return { status: "error", message: "Unknown source." };

  const supabase = await createClient();
  const { data: lib } = await supabase.from("source_library").select("used_by").eq("id", id).maybeSingle();
  if (lib && lib.used_by > 0) {
    return { status: "error", message: `This source is used ${lib.used_by} time(s). Remove it from those items first.` };
  }
  const { error } = await supabase.from("sources").delete().eq("id", id);
  if (error) return { status: "error", message: userMessage(error, "Couldn't delete the source. It may still be in use.") };
  revalidatePath("/admin/sources");
  redirect("/admin/sources?deleted=1");
}
