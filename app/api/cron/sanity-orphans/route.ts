import { NextResponse } from "next/server";
import { isCronRequest } from "@/lib/cron";
import { createServiceClient } from "@/lib/supabase/service";
import { getSanityWriteClient } from "@/lib/sanity/client";

// Admin PRD 11.5: weekly list of Sanity images with no media row (Vercel cron, Monday 03:30 IST).
// Read-only in Sanity: admins remove orphans from the dashboard.
export const maxDuration = 60;

type Asset = { id: string; url: string; filename: string | null; size: number | null; uploaded_at: string | null };

const PAGE = 1000;
/** Safety limit: 200 pages = 200,000 images. Past it the run fails rather than save a partial list. */
const MAX_PAGES = 200;
const QUERY = `*[_type == "sanity.imageAsset" && _id > $last] | order(_id) [0...${PAGE}] { "id": _id, url, "filename": originalFilename, size, "uploaded_at": _createdAt }`;

export async function GET(request: Request) {
  if (!isCronRequest(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createServiceClient();
  if (!supabase) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not set" }, { status: 500 });

  const assets: Asset[] = [];
  try {
    const sanity = getSanityWriteClient();
    let last = "";
    let complete = false;
    for (let i = 0; i < MAX_PAGES; i++) {
      const page = await sanity.fetch<Asset[]>(QUERY, { last });
      assets.push(...page);
      if (page.length < PAGE) {
        complete = true;
        break;
      }
      last = page[page.length - 1].id;
    }
    if (!complete) {
      console.error(`[cron] Sanity asset list stopped at the ${MAX_PAGES}-page limit; the orphan list was not updated.`);
      return NextResponse.json({ error: "Too many Sanity assets to list in one run" }, { status: 500 });
    }
  } catch (e) {
    console.error("[cron] Sanity asset list failed:", e);
    return NextResponse.json({ error: "Couldn't list Sanity assets" }, { status: 502 });
  }

  const { data, error } = await supabase.rpc("replace_sanity_orphans", { p_assets: assets });
  if (error) {
    console.error("[cron] replace_sanity_orphans failed:", error);
    return NextResponse.json({ error: "Couldn't save the list" }, { status: 500 });
  }
  return NextResponse.json({ assets: assets.length, orphans: data });
}
