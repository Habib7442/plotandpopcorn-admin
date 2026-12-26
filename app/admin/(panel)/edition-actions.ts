"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { userMessage } from "@/lib/errors";
import { formValues, zodFieldErrors, type FormState } from "@/lib/form";
import { istToIso, isTime } from "@/lib/format";
import { createPreviewLink, optionalUuid, queueRevalidate, revokePreviewLinks, seoSchema, siteOrigin } from "@/lib/admin/editor";
import { addDays, isDate, isFriday, isMonday, sitePaths } from "@/lib/admin/release";

// PRD 8.10 weekly OTT edition, 8.13 songs week edition and 8.11 month edition:
// title, intro, top picks, SEO, status.

const FIELDS = ["title", "intro_md", "seo_title", "meta_description", "og_image_id", "canonical_url", "schema_type", "publish_date", "publish_time"];
const MAX_PICKS = 5;

const schema = z.object({
  title: z.string().trim().min(10, "Use at least 10 characters").max(120, "Use at most 120 characters"),
  intro_md: z.string().trim().max(1200, "Use at most 1,200 characters"),
  ...seoSchema,
  og_image_id: optionalUuid("Choose an image from the list"),
  schema_type: z.enum(["ItemList", "CollectionPage"], { message: "Choose a schema type" }),
});

function editionPath(type: string, start: string): string {
  if (type === "ott_week") return sitePaths.ottWeek(start);
  if (type === "songs_week") return sitePaths.songsWeek(start);
  return sitePaths.releasesMonth(start.slice(0, 7));
}

/** The "this week" page and admin screens each edition type touches. */
const CURRENT_PATH: Record<string, string> = { ott_week: "/ott/this-week", songs_week: "/songs/this-week", releases_month: "/releases" };
const adminPaths = (type: string, start: string) =>
  type === "ott_week" ? [`/admin/ott/weeks/${start}`, "/admin/ott"] : type === "songs_week" ? [`/admin/songs/weeks/${start}`, "/admin/songs"] : ["/admin/releases"];

function validPeriod(type: string, start: string): boolean {
  if (type === "ott_week") return isFriday(start);
  if (type === "songs_week") return isMonday(start);
  if (type === "releases_month") return isDate(start) && start.endsWith("-01");
  return false;
}

export async function saveEdition(_prev: FormState, formData: FormData): Promise<FormState> {
  const at = Date.now();
  if (!(await getStaff())) return { status: "error", message: "Your session ended. Sign in again.", at };
  const type = String(formData.get("edition_type") ?? "");
  const start = String(formData.get("period_start") ?? "");
  if (!validPeriod(type, start)) return { status: "error", message: "Unknown week or month.", at };
  const intent = String(formData.get("intent") ?? "save");
  const values = formValues(formData, FIELDS);
  const parsed = schema.safeParse({ ...values, noindex: formData.get("noindex") === "on" });
  const errors: Record<string, string> = parsed.success ? {} : zodFieldErrors(parsed.error);

  const supabase = await createClient();
  const { data: current, error: readError } = await supabase.from("editions").select("id, status").eq("edition_type", type).eq("period_start", start).maybeSingle();
  if (readError) return { status: "error", message: userMessage(readError), at };
  const wasLive = current?.status === "published";

  // Status the save leads to.
  let status: string = current?.status ?? "draft";
  let publishAt: string | null | undefined;
  if (intent === "publish") {
    status = "published";
    publishAt = null;
  } else if (intent === "unpublish") {
    status = "draft";
    publishAt = null;
  } else if (intent === "schedule") {
    status = "scheduled";
    if (!isDate(values.publish_date ?? "")) errors.publish_date = "Use YYYY-MM-DD";
    if (!isTime(values.publish_time ?? "")) errors.publish_time = "Use HH:MM, 24-hour";
    if (!errors.publish_date && !errors.publish_time) {
      publishAt = istToIso(values.publish_date, values.publish_time);
      if (!publishAt || new Date(publishAt).getTime() < Date.now() + 60_000) errors.publish_date = "Choose a time in the future";
    }
  }
  if ((status === "published" || status === "scheduled") && parsed.success && parsed.data.intro_md.length < 80) {
    errors.intro_md = `Write an intro of at least 80 characters to ${status === "published" ? "publish" : "schedule"} (now ${parsed.data.intro_md.length})`;
  }

  // Top picks (weekly only): releases or charted songs of that week, in order, no repeats.
  const picks = [...new Set(Array.from({ length: MAX_PICKS }, (_, i) => String(formData.get(`pick_${i}`) ?? "")).filter((v) => z.uuid().safeParse(v).success))];
  if (type === "ott_week" && picks.length) {
    const { data: valid } = await supabase.from("ott_releases").select("id").in("id", picks).gte("release_date", start).lte("release_date", addDays(start, 6)).eq("date_precision", "day");
    const ok = new Set((valid ?? []).map((r) => r.id as string));
    picks.forEach((p, i) => {
      if (!ok.has(p)) errors[`pick_${i}`] = "This release is no longer in this week";
    });
  }
  if (type === "songs_week" && picks.length) {
    const { data: valid } = await supabase.from("chart_entries").select("song_id").in("song_id", picks).eq("week_start", start);
    const ok = new Set((valid ?? []).map((r) => r.song_id as string));
    picks.forEach((p, i) => {
      if (!ok.has(p)) errors[`pick_${i}`] = "This song is no longer on a chart this week";
    });
  }
  if (!parsed.success || Object.keys(errors).length) return { status: "error", message: "Please fix the errors below.", fieldErrors: errors, values, at };

  const d = parsed.data;
  const fields = {
    title: d.title,
    intro_md: d.intro_md || null,
    seo_title: d.seo_title,
    meta_description: d.meta_description,
    og_image_id: d.og_image_id,
    canonical_url: d.canonical_url,
    schema_type: d.schema_type,
    noindex: d.noindex,
  };

  // Order matters: fields first (status unchanged, a new edition starts as a
  // draft), then the picks, and only then the status change. A publish never
  // goes live before its picks are saved; a failed step stops with an error.
  let id = current?.id as string | undefined;
  if (id) {
    const { error } = await supabase.from("editions").update(fields).eq("id", id);
    if (error) return { status: "error", message: userMessage(error), values, at };
  } else {
    const { data, error } = await supabase.from("editions").insert({ ...fields, edition_type: type, period_start: start, status: "draft" }).select("id").single();
    if (error) return { status: "error", message: error.code === "23505" ? "Someone else just started this edition. Reload the page." : userMessage(error), values, at };
    id = data.id as string;
  }

  if (type === "ott_week" || type === "songs_week") {
    const { error: delError } = await supabase.from("edition_items").delete().eq("edition_id", id);
    if (delError) return { status: "error", message: `Saved, but the top picks couldn't be updated: ${userMessage(delError)} The status did not change.`, values, at };
    if (picks.length) {
      const target = type === "ott_week" ? "ott_release_id" : "song_id";
      const { error: insError } = await supabase.from("edition_items").insert(picks.map((p, i) => ({ edition_id: id, [target]: p, position: i })));
      if (insError) return { status: "error", message: `Saved, but the top picks couldn't be saved: ${userMessage(insError)} The status did not change.`, values, at };
    }
  }

  if (status !== (current?.status ?? "draft") || publishAt !== undefined) {
    const patch: Record<string, unknown> = { status };
    if (publishAt !== undefined) patch.publish_at = publishAt;
    const { error } = await supabase.from("editions").update(patch).eq("id", id);
    if (error) return { status: "error", message: `Saved, but the status didn't change: ${userMessage(error)}`, values, at };
  }

  const path = editionPath(type, start);
  const nowLive = status === "published";
  if (wasLive || nowLive) await queueRevalidate(supabase, [path, CURRENT_PATH[type], "/", "/sitemap.xml"]);
  if (intent === "unpublish") await revokePreviewLinks(supabase, "edition", id).catch(() => 0);

  for (const p of adminPaths(type, start)) revalidatePath(p);

  if (intent === "preview") {
    const url = await createPreviewLink(supabase, "edition", id, path);
    if (!url) return { status: "error", message: "Saved, but the preview link couldn't be created. Try again.", at };
    return { status: "success", message: "Saved. Private preview link (valid for 7 days):", previewUrl: url, at };
  }
  const messages: Record<string, string> = {
    publish: "Published.",
    update: "Updated on the public site.",
    unpublish: "Unpublished. The page is now a draft.",
    schedule: "Scheduled.",
    save: "Draft saved.",
  };
  return {
    status: "success",
    message: messages[intent] ?? "Saved.",
    liveUrl: nowLive ? `${await siteOrigin(supabase)}${path}` : undefined,
    at,
  };
}
