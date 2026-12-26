"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAdminForAction } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { userMessage } from "@/lib/errors";
import { formValues, zodFieldErrors, type FormState } from "@/lib/form";
import { queueRevalidate } from "@/lib/admin/editor";
import { loadTargets } from "@/lib/admin/corrections";

const schema = z.object({
  note: z.string().trim().min(10, "Use at least 10 characters").max(300, "Use at most 300 characters"),
  is_public: z.string().transform((v) => v === "on"),
});

/** PRD 8.18: admins can fix a note's wording or hide it from the public page. */
export async function saveCorrection(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getAdminForAction())) return { status: "error", message: "Only admins can edit corrections." };
  const id = String(formData.get("id") ?? "");
  if (!z.uuid().safeParse(id).success) return { status: "error", message: "Unknown correction." };
  const values = formValues(formData, ["note", "is_public"]);
  const parsed = schema.safeParse({ note: values.note, is_public: values.is_public ?? "" });
  if (!parsed.success) return { status: "error", message: "Please fix the errors below.", fieldErrors: zodFieldErrors(parsed.error), values };

  const supabase = await createClient();
  const { data: row, error } = await supabase
    .from("corrections")
    .update({ note: parsed.data.note, is_public: parsed.data.is_public })
    .eq("id", id)
    .select("entity_type, entity_id")
    .maybeSingle();
  if (error) return { status: "error", message: userMessage(error), values };
  if (!row) return { status: "error", message: "This correction no longer exists.", values };

  const target = (await loadTargets(supabase, [row])).get(`${row.entity_type}|${row.entity_id}`);
  await queueRevalidate(supabase, ["/corrections", ...(target ? [target.publicPath] : [])]);
  revalidatePath("/admin/corrections");
  revalidatePath(`/admin/corrections/${id}`);
  return { status: "success", message: parsed.data.is_public ? "Correction saved." : "Correction saved and hidden from the public site." };
}
