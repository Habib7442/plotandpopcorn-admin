"use server";

import { revalidatePath } from "next/cache";
import { getAdminForAction } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { logEvent } from "@/lib/admin/release-db";
import { deleteAssetIfUnreferenced } from "@/lib/media-upload";
import type { FormState } from "@/lib/form";

const ASSET_ID = /^image-[A-Za-z0-9]+-\d+x\d+-[a-z]+$/;

/** Admin PRD 11.5: an admin removes one unused Sanity image the weekly check found. */
export async function removeOrphan(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getAdminForAction())) return { status: "error", message: "Only admins can remove images." };
  const assetId = String(formData.get("asset_id") ?? "");
  if (!ASSET_ID.test(assetId)) return { status: "error", message: "Unknown image." };
  const supabase = await createClient();

  const { data: listed } = await supabase.from("sanity_orphans").select("asset_id").eq("asset_id", assetId).maybeSingle();
  if (!listed) return { status: "error", message: "This image is no longer on the list. Reload the page." };

  // Checks the media table again right before deleting: an image may have been added since the weekly run.
  const removed = await deleteAssetIfUnreferenced(supabase, assetId);
  if (!removed) {
    const { data: used } = await supabase.from("media").select("id").eq("sanity_asset_id", assetId).limit(1);
    if (used && used.length) {
      await supabase.from("sanity_orphans").delete().eq("asset_id", assetId);
      revalidatePath("/admin/media/unused");
      return { status: "error", message: "This image is in the media library now, so it was kept and taken off the list." };
    }
    return { status: "error", message: "Sanity didn't delete the image. Try again later." };
  }
  await supabase.from("sanity_orphans").delete().eq("asset_id", assetId);
  await logEvent(supabase, "media.orphan_removed", "media", null, `Removed unused Sanity image ${assetId}`);
  revalidatePath("/admin/media/unused");
  revalidatePath("/admin");
  return { status: "success", message: "Image removed from Sanity." };
}
