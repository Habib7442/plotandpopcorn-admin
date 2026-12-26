"use server";

import { revalidatePath } from "next/cache";
import { getAdminForAction } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { userMessage } from "@/lib/errors";
import { logEvent } from "@/lib/admin/release-db";
import { getSanityWriteClient } from "@/lib/sanity/client";
import type { FormState } from "@/lib/form";

const ASSET_ID = /^image-[A-Za-z0-9]+-\d+x\d+-[a-z]+$/;

/**
 * Admin PRD 11.5: an admin removes one unused Sanity image the weekly check found.
 * begin_orphan_removal marks the row and checks media in one step; while marked,
 * the database refuses a media row for this file, so an upload of the same file
 * can't slip in between the check and the delete.
 */
export async function removeOrphan(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getAdminForAction())) return { status: "error", message: "Only admins can remove images." };
  const assetId = String(formData.get("asset_id") ?? "");
  if (!ASSET_ID.test(assetId)) return { status: "error", message: "Unknown image." };
  const supabase = await createClient();

  const { data: claim, error: claimError } = await supabase.rpc("begin_orphan_removal", { p_asset: assetId });
  if (claimError) return { status: "error", message: userMessage(claimError, "Couldn't start the removal. Try again.") };
  if (claim === "gone") {
    revalidatePath("/admin/media/unused");
    return { status: "error", message: "This image is no longer on the list. Reload the page." };
  }
  if (claim === "in_use") {
    revalidatePath("/admin/media/unused");
    revalidatePath("/admin");
    return { status: "error", message: "This image is in the media library now, so it was kept and taken off the list." };
  }

  try {
    await getSanityWriteClient().delete(assetId);
  } catch (error) {
    console.error("[admin] couldn't delete Sanity asset:", assetId, error);
    const { error: cancelError } = await supabase.rpc("end_orphan_removal", { p_asset: assetId, p_removed: false });
    if (cancelError) console.error("[admin] couldn't call off the orphan removal:", assetId, cancelError);
    return { status: "error", message: "Sanity didn't delete the image. Try again later." };
  }

  const { error: endError } = await supabase.rpc("end_orphan_removal", { p_asset: assetId, p_removed: true });
  await logEvent(supabase, "media.orphan_removed", "media", null, `Removed unused Sanity image ${assetId}`);
  revalidatePath("/admin/media/unused");
  revalidatePath("/admin");
  if (endError) {
    console.error("[admin] orphan list update failed after the Sanity delete:", assetId, endError);
    return { status: "error", message: "The file was deleted from Sanity, but the list couldn't be updated. It may still show here until the next weekly check." };
  }
  return { status: "success", message: "Image removed from Sanity." };
}
