import "server-only";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSanityWriteClient } from "@/lib/sanity/client";
import { userMessage } from "@/lib/errors";
import { formValues, zodFieldErrors, type FormState } from "@/lib/form";
import { ALLOWED_TYPES, MAX_BYTES, MEDIA_ORIGIN_VALUES, MEDIA_USE_VALUES, minWidthFor } from "@/lib/media";
import { optionalHttpsUrl } from "@/lib/sources";

// Media upload (PRD 8.17, 11.3). Used by the Media library and, later, by the
// inline "Upload new" in the post and movie editors.

export const MEDIA_FIELDS = [
  "alt_text",
  "origin",
  "credit",
  "license_note",
  "license_url",
  "caption",
  "use",
  "ai_generated",
  "depicts_real_person",
] as const;

const checkbox = z
  .union([z.literal("on"), z.literal("true"), z.literal("")])
  .optional()
  .transform((v) => v === "on" || v === "true");

export const mediaFieldsSchema = z
  .object({
    alt_text: z.string().trim().min(10, "Use at least 10 characters").max(125, "Use at most 125 characters"),
    origin: z.enum(MEDIA_ORIGIN_VALUES, { message: "Choose where the image comes from" }),
    ai_generated: checkbox,
    depicts_real_person: checkbox,
    credit: z.string().trim().max(120, "Use at most 120 characters").transform((v) => v || null),
    license_note: z.string().trim().max(300, "Use at most 300 characters").transform((v) => v || null),
    license_url: optionalHttpsUrl,
    caption: z.string().trim().max(200, "Use at most 200 characters").transform((v) => v || null),
  })
  .superRefine((d, ctx) => {
    if (d.ai_generated && d.depicts_real_person) {
      ctx.addIssue({ code: "custom", path: ["depicts_real_person"], message: "AI images of real people are not allowed" });
    }
    if ((d.origin === "licensed" || d.origin === "press_kit") && !d.credit) {
      ctx.addIssue({ code: "custom", path: ["credit"], message: "Credit is required for licensed and press-kit images" });
    }
    if (d.origin === "licensed" && !d.license_note) {
      ctx.addIssue({ code: "custom", path: ["license_note"], message: "Add the licence or permission note" });
    }
  });

export type MediaFields = z.infer<typeof mediaFieldsSchema>;

export function readMediaFields(formData: FormData) {
  return mediaFieldsSchema.safeParse({
    alt_text: formData.get("alt_text") ?? "",
    origin: formData.get("origin") ?? "",
    ai_generated: formData.get("ai_generated") ?? "",
    depicts_real_person: formData.get("depicts_real_person") ?? "",
    credit: formData.get("credit") ?? "",
    license_note: formData.get("license_note") ?? "",
    license_url: formData.get("license_url") ?? "",
    caption: formData.get("caption") ?? "",
  });
}

/** Checks the first bytes, so a renamed file can't pass as an image. */
function sniffType(buf: Buffer): (typeof ALLOWED_TYPES)[number] | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

function safeFileName(name: string): string {
  const cleaned = name.replace(/[^\w.\- ]+/g, "").trim().slice(0, 120);
  return cleaned || "image";
}

/**
 * Deletes a Sanity asset only when no media row points to it. Sanity gives
 * identical files the same asset id, so another upload of the same file may
 * have recorded it in the meantime; in that case (or if we can't tell) the
 * file is kept. Returns true when the asset was deleted.
 */
export async function deleteAssetIfUnreferenced(supabase: SupabaseClient, assetId: string): Promise<boolean> {
  const { data, error } = await supabase.from("media").select("id").eq("sanity_asset_id", assetId).limit(1);
  if (error || (data && data.length > 0)) {
    if (error) console.error("[admin] kept Sanity asset; couldn't check whether it is in use:", assetId, error.message);
    return false;
  }
  try {
    await getSanityWriteClient().delete(assetId);
    return true;
  } catch (error) {
    console.error("[admin] couldn't delete Sanity asset:", assetId, error);
    return false;
  }
}

export type UploadResult =
  | { ok: true; mediaId: string; existing: false }
  | { ok: true; mediaId: string; existing: true; altText: string }
  | { ok: false; state: FormState };

/**
 * Validates the form, uploads the file to Sanity and records the media row
 * with the caller's Supabase session (so RLS and the audit log apply).
 * The caller must already have checked that the user is staff.
 * `fileField` is the name of the file input (rule A6: one labelled input).
 */
export async function uploadMedia(
  supabase: SupabaseClient,
  formData: FormData,
  fileField = "file",
): Promise<UploadResult> {
  const values = formValues(formData, [...MEDIA_FIELDS]);
  const fail = (message: string, fieldErrors?: Record<string, string>): UploadResult => ({
    ok: false,
    state: { status: "error", message, fieldErrors, values },
  });

  const parsed = readMediaFields(formData);
  const use = z.enum(MEDIA_USE_VALUES).safeParse(formData.get("use") ?? "cover");
  const file = formData.get(fileField);
  const fieldErrors: Record<string, string> = parsed.success ? {} : zodFieldErrors(parsed.error);
  if (!use.success) fieldErrors.use = "Choose what the image is for";
  if (!(file instanceof File) || file.size === 0) fieldErrors[fileField] = "Choose an image file";
  else if (file.size > MAX_BYTES) fieldErrors[fileField] = "The file is larger than 5 MB";
  else if (!(ALLOWED_TYPES as readonly string[]).includes(file.type)) fieldErrors[fileField] = "Use a JPEG, PNG or WebP image";
  if (!parsed.success || Object.keys(fieldErrors).length > 0 || !(file instanceof File) || !use.success) {
    return fail("Please fix the errors below.", fieldErrors);
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const sniffed = sniffType(buf);
  if (!sniffed) return fail("Please fix the errors below.", { [fileField]: "This file isn't a JPEG, PNG or WebP image" });

  // 1. Upload the original to Sanity.
  let asset: { _id: string; url: string; size: number; mimeType: string; metadata?: { dimensions?: { width: number; height: number } } };
  try {
    asset = await getSanityWriteClient().assets.upload("image", buf, {
      filename: safeFileName(file.name),
      contentType: sniffed,
    });
  } catch (error) {
    console.error("[admin] Sanity upload failed:", error);
    return fail("The image couldn't be uploaded to storage. Try again in a minute.");
  }

  // 2. Same file already in the library? Sanity reuses the asset; link to the existing row.
  const { data: existing, error: lookupError } = await supabase
    .from("media")
    .select("id, alt_text")
    .eq("sanity_asset_id", asset._id)
    .maybeSingle();
  if (lookupError) {
    // We can't tell whether another row owns this file, so leave it in place.
    console.error("[admin] duplicate check failed after upload:", asset._id, lookupError.message);
    return fail("The image couldn't be checked against the library. Try again in a minute.");
  }
  if (existing) return { ok: true, mediaId: existing.id, existing: true, altText: existing.alt_text };

  // 3. Checks that need Sanity's metadata. A rejected file leaves nothing behind.
  const width = asset.metadata?.dimensions?.width ?? 0;
  const height = asset.metadata?.dimensions?.height ?? 0;
  const minWidth = minWidthFor(use.data);
  if (!(ALLOWED_TYPES as readonly string[]).includes(asset.mimeType) || width <= 0 || height <= 0) {
    await deleteAssetIfUnreferenced(supabase, asset._id);
    return fail("Please fix the errors below.", { [fileField]: "Use a JPEG, PNG or WebP image" });
  }
  if (width < minWidth) {
    await deleteAssetIfUnreferenced(supabase, asset._id);
    return fail("Please fix the errors below.", {
      [fileField]: `The image is ${width} px wide; this use needs at least ${minWidth} px`,
    });
  }

  // 4. Record it with the user's session. If that fails, remove the file again.
  const { data: row, error } = await supabase
    .from("media")
    .insert({
      sanity_asset_id: asset._id,
      sanity_url: asset.url,
      file_name: safeFileName(file.name),
      mime_type: asset.mimeType,
      width,
      height,
      bytes: asset.size,
      ...parsed.data,
    })
    .select("id")
    .single();
  if (error || !row) {
    await deleteAssetIfUnreferenced(supabase, asset._id);
    return fail(userMessage(error, "The image couldn't be saved. Nothing was uploaded."));
  }
  return { ok: true, mediaId: row.id, existing: false };
}

/**
 * After a media row is deleted: removes its Sanity file unless a new row
 * already uses the same file again. Logs a failure for later clean-up (PRD 11.5).
 */
export async function deleteSanityAssetOrLog(supabase: SupabaseClient, assetId: string, mediaId: string) {
  const deleted = await deleteAssetIfUnreferenced(supabase, assetId);
  if (!deleted) {
    const { data: reused } = await supabase.from("media").select("id").eq("sanity_asset_id", assetId).limit(1);
    if (reused && reused.length > 0) return; // re-uploaded meanwhile: the file is in use again
    await supabase.rpc("log_event", {
      p_action: "media.sanity_delete_failed",
      p_entity_type: "media",
      p_entity_id: mediaId,
      p_summary: `Sanity asset ${assetId} could not be deleted; remove it by hand`,
    });
  }
}
