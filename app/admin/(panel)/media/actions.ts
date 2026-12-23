"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getAdminForAction, getStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { userMessage } from "@/lib/errors";
import { formValues, zodFieldErrors, type FormState } from "@/lib/form";
import { deleteSanityAssetOrLog, MEDIA_FIELDS, readMediaFields, uploadMedia } from "@/lib/media-upload";

const NOT_STAFF: FormState = { status: "error", message: "Your session has ended. Sign in again." };

/** PRD 8.17: upload on /admin/media/new. */
export async function uploadMediaAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getStaff())) return NOT_STAFF;
  const supabase = await createClient();
  const result = await uploadMedia(supabase, formData);
  if (!result.ok) return result.state;
  if (result.existing) {
    return {
      status: "error",
      message: "This image is already in the media library.",
      link: { href: `/admin/media/${result.mediaId}`, label: "Open it" },
      values: formValues(formData, [...MEDIA_FIELDS]),
    };
  }
  revalidatePath("/admin/media");
  redirect(`/admin/media/${result.mediaId}?uploaded=1`);
}

/** Edit the metadata of an existing image (the file itself can't be replaced). */
export async function updateMediaAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getStaff())) return NOT_STAFF;
  const id = String(formData.get("id") ?? "");
  if (!z.uuid().safeParse(id).success) return { status: "error", message: "Unknown image." };
  const values = formValues(formData, [...MEDIA_FIELDS]);
  const parsed = readMediaFields(formData);
  if (!parsed.success) {
    return { status: "error", message: "Please fix the errors below.", fieldErrors: zodFieldErrors(parsed.error), values };
  }
  const supabase = await createClient();
  const { data: updated, error } = await supabase.from("media").update(parsed.data).eq("id", id).select("id").maybeSingle();
  if (error) return { status: "error", message: userMessage(error), values };
  if (!updated) return { status: "error", message: "This image no longer exists, or you can't edit it.", values };
  revalidatePath("/admin/media");
  revalidatePath(`/admin/media/${id}`);
  return { status: "success", message: "Image details saved." };
}

/** Admin only, and only when nothing uses the image (PRD 11.5). Row first, then the Sanity file. */
export async function deleteMediaAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getAdminForAction())) return { status: "error", message: "Only admins can delete images." };
  const id = String(formData.get("id") ?? "");
  if (!z.uuid().safeParse(id).success) return { status: "error", message: "Unknown image." };

  const supabase = await createClient();
  const { data: m } = await supabase.from("media_library").select("sanity_asset_id, used_by").eq("id", id).maybeSingle();
  if (!m) return { status: "error", message: "This image no longer exists." };
  if (m.used_by > 0) return { status: "error", message: `This image is used ${m.used_by} time(s). Replace it on those items first.` };

  // The database refuses the delete while anything references the image
  // (ON DELETE RESTRICT), even if a reference was added after the check above.
  const { data: deleted, error } = await supabase.from("media").delete().eq("id", id).select("id").maybeSingle();
  if (error) {
    const inUse = error.code === "23503";
    return { status: "error", message: inUse ? "This image is now in use. Replace it on those items first." : userMessage(error, "Couldn't delete the image.") };
  }
  if (!deleted) return { status: "error", message: "This image no longer exists, or you can't delete it." };
  await deleteSanityAssetOrLog(supabase, m.sanity_asset_id, id);

  revalidatePath("/admin/media");
  redirect("/admin/media?deleted=1");
}

export type InlineUploadResult =
  | { ok: true; existing: boolean; item: { id: string; label: string; detail: string; image: { src: string; width: number; height: number; alt: string } } }
  | { ok: false; state: FormState };

/** PRD 8.3 section 5: "Upload new" inside an editor. Returns the media item to select. */
export async function uploadMediaInline(formData: FormData): Promise<InlineUploadResult> {
  if (!(await getStaff())) return { ok: false, state: NOT_STAFF };
  const supabase = await createClient();
  const result = await uploadMedia(supabase, formData, "cover_file");
  if (!result.ok) return { ok: false, state: result.state };
  const { data: m } = await supabase.from("media").select("id, alt_text, sanity_url, width, height, file_name").eq("id", result.mediaId).maybeSingle();
  if (!m) return { ok: false, state: { status: "error", message: "The image was uploaded but couldn't be read back. Search for it in the picker." } };
  revalidatePath("/admin/media");
  return {
    ok: true,
    existing: result.existing,
    item: { id: m.id, label: m.alt_text, detail: `${m.width}×${m.height} · ${m.file_name}`, image: { src: m.sanity_url, width: m.width, height: m.height, alt: m.alt_text } },
  };
}
