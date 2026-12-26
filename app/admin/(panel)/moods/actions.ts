"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getAdminForAction, getStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { userMessage } from "@/lib/errors";
import { formValues, zodFieldErrors, type FormState } from "@/lib/form";
import { optionalSlug } from "@/lib/admin/slug";
import { checklistFor, nextStatus, readIntent, SUCCESS_TEXT, type Status } from "@/lib/admin/intent";
import { fail, hardFailures, markdownChecks, pass, seoChecks, warn, type Check } from "@/lib/admin/checks";
import { logEvent } from "@/lib/admin/release-db";
import { createPreviewLink, liveUrl, optionalUuid, publicPath, queueRevalidate, revokePreviewLinks, seoSchema, slugTaken, uniqueSlug } from "@/lib/admin/editor";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const MIN_LIVE = 5;
const NOT_STAFF: FormState = { status: "error", message: "Your session has ended. Sign in again." };

const schema = z.object({
  name: z.string().trim().min(2, "Use at least 2 characters").max(60, "Use at most 60 characters"),
  slug: optionalSlug,
  tagline: z.string().trim().max(120, "Use at most 120 characters").transform((v) => v || null),
  sort_order: z
    .string()
    .trim()
    .refine((v) => v === "" || /^-?\d{1,4}$/.test(v), "Enter a whole number")
    .transform((v) => (v === "" ? 0 : Number(v))),
  intro_md: z.string().trim().max(1000, "Use at most 1,000 characters").transform((v) => v || null),
  og_image_id: optionalUuid("Choose an image from the list"),
  schema_type: z.enum(["ItemList", "CollectionPage"], { message: "Choose a schema type" }),
  ...seoSchema,
});

async function allowlist(supabase: Supabase): Promise<string[]> {
  const { data } = await supabase.from("site_settings").select("embed_allowlist").maybeSingle();
  return (data?.embed_allowlist as string[] | undefined) ?? [];
}

/** Live picks whose movie page is published: the ones the public page shows. */
async function liveCount(supabase: Supabase, moodId: string): Promise<number> {
  const { count } = await supabase.from("mood_items").select("id, movies!inner(status)", { count: "exact", head: true }).eq("mood_id", moodId).eq("is_live", true).eq("movies.status", "published");
  return count ?? 0;
}

/** Public pages a mood shows on. */
function moodPaths(...slugs: (string | null | undefined)[]): string[] {
  return [...slugs.filter((s): s is string => Boolean(s)).map((s) => publicPath("moods", s)), "/mood", "/", "/ig", "/sitemap.xml"];
}

/** PRD 8.12: create or edit a mood. One action for every action-bar button. */
export async function saveMood(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getStaff())) return NOT_STAFF;
  const intent = readIntent(formData);
  const id = String(formData.get("id") ?? "");
  if (id && !z.uuid().safeParse(id).success) return { status: "error", message: "Unknown mood." };
  const supabase = await createClient();
  const at = Date.now();

  if (intent === "revoke_previews") {
    if (!id) return { status: "error", message: "Save the mood first." };
    try {
      const n = await revokePreviewLinks(supabase, "mood", id);
      return { status: "success", message: n ? `Revoked ${n} preview link(s).` : "There were no active preview links.", at };
    } catch (e) {
      return { status: "error", message: userMessage(e), at };
    }
  }

  const parsed = schema.safeParse({
    name: formData.get("name") ?? "",
    slug: formData.get("slug") ?? "",
    tagline: formData.get("tagline") ?? "",
    sort_order: formData.get("sort_order") ?? "",
    intro_md: formData.get("intro_md") ?? "",
    og_image_id: formData.get("og_image_id") ?? "",
    schema_type: formData.get("schema_type") ?? "ItemList",
    seo_title: formData.get("seo_title") ?? "",
    meta_description: formData.get("meta_description") ?? "",
    canonical_url: formData.get("canonical_url") ?? "",
    noindex: formData.get("noindex") === "on",
  });
  if (!parsed.success) return { status: "error", message: "Please fix the errors below.", fieldErrors: zodFieldErrors(parsed.error), at };
  const data = parsed.data;

  let current: { status: Status; slug: string } | null = null;
  if (id) {
    const { data: row, error } = await supabase.from("moods").select("status, slug").eq("id", id).maybeSingle();
    if (error) return { status: "error", message: userMessage(error), at };
    if (!row) return { status: "error", message: "This mood no longer exists.", at };
    current = row as { status: Status; slug: string };
  }

  let slug = data.slug;
  if (slug) {
    if (await slugTaken(supabase, "moods", slug, id || undefined)) {
      return { status: "error", message: "Please fix the errors below.", fieldErrors: { slug: "Another mood already uses this slug" }, at };
    }
  } else {
    const made = await uniqueSlug(supabase, "moods", data.name, id || undefined);
    if (!made) return { status: "error", message: "Couldn't make a slug from the name. Type one.", fieldErrors: { slug: "Type a slug" }, at };
    slug = made;
  }

  // Publish checklist (PRD 12.3, 8.12).
  const which = checklistFor(intent);
  if (which) {
    const live = id ? await liveCount(supabase, id) : 0;
    const introLen = data.intro_md?.length ?? 0;
    const checks: Check[] = [
      pass("H2", `Slug ${slug} is valid and free.`),
      introLen >= 80 ? pass("M1", `Intro is ${introLen} characters.`) : fail("M1", `Write an intro of 80 to 1,000 characters (now ${introLen}).`),
      live >= MIN_LIVE || current?.status === "published"
        ? pass("M2", `${live} live picks with published movie pages.`)
        : fail("M2", `Publish at least ${MIN_LIVE} picks with published movie pages first (now ${live}).`),
      ...(live < MIN_LIVE && current?.status === "published" ? [warn("M2", `Only ${live} live picks are showing. Add more to keep the page useful.`)] : []),
      data.tagline ? pass("M3", "Tagline is set.") : warn("M3", "Add a tagline for the mood picker, for example \"Feeling low? Have a good cry\"."),
      ...markdownChecks("Intro", data.intro_md, await allowlist(supabase)),
      ...seoChecks(data.seo_title, data.meta_description),
    ];
    if (intent.startsWith("check_")) return { status: "idle", checks, confirm: which, at };
    if (hardFailures(checks).length) return { status: "error", message: "The checklist has failed checks.", checks, confirm: which, at };
  }

  const next = nextStatus(intent, current?.status ?? null);
  if ("error" in next) return { status: "error", message: next.error, at };
  if (!id && next.status !== "draft") return { status: "error", message: "Save the draft first.", at };
  if (next.status === "scheduled") return { status: "error", message: "Moods publish straight away; they can't be scheduled.", at };

  const row = {
    name: data.name,
    slug,
    tagline: data.tagline,
    sort_order: data.sort_order,
    intro_md: data.intro_md,
    seo_title: data.seo_title,
    meta_description: data.meta_description,
    og_image_id: data.og_image_id,
    canonical_url: data.canonical_url,
    schema_type: data.schema_type,
    noindex: data.noindex,
    status: next.status,
  };

  if (!id) {
    const { data: created, error } = await supabase.from("moods").insert(row).select("id").single();
    if (error) {
      if (error.code === "23505") return { status: "error", message: "Please fix the errors below.", fieldErrors: { slug: "Another mood already uses this slug" }, at };
      return { status: "error", message: userMessage(error), at };
    }
    revalidatePath("/admin/moods");
    redirect(`/admin/moods/${created.id}?saved=1`);
  }

  const { data: updated, error } = await supabase.from("moods").update(row).eq("id", id).select("id").maybeSingle();
  if (error) {
    if (error.code === "23505") return { status: "error", message: "Please fix the errors below.", fieldErrors: { slug: "Another mood already uses this slug" }, at };
    return { status: "error", message: userMessage(error), at };
  }
  if (!updated) return { status: "error", message: "This mood no longer exists, or you can't edit it.", at };

  const wasLive = current?.status === "published";
  const isLive = next.status === "published";
  if (wasLive || isLive || intent === "archive") await queueRevalidate(supabase, moodPaths(slug, current?.slug !== slug ? current?.slug : null));

  revalidatePath("/admin/moods");
  revalidatePath(`/admin/moods/${id}`);

  if (intent === "preview") {
    const url = await createPreviewLink(supabase, "mood", id, publicPath("moods", slug));
    if (!url) return { status: "error", message: "Saved, but the preview link couldn't be created. Try again.", at };
    return { status: "success", message: SUCCESS_TEXT.preview, previewUrl: url, at };
  }
  return { status: "success", message: SUCCESS_TEXT[intent] ?? "Saved.", liveUrl: isLive ? await liveUrl(supabase, "moods", slug) : undefined, at };
}

/** Admin only; the slug must be typed to go ahead. */
export async function deleteMood(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getAdminForAction())) return { status: "error", message: "Only admins can delete moods." };
  const id = String(formData.get("id") ?? "");
  if (!z.uuid().safeParse(id).success) return { status: "error", message: "Unknown mood." };
  const supabase = await createClient();
  const { data: mood } = await supabase.from("moods").select("slug, status").eq("id", id).maybeSingle();
  if (!mood) return { status: "error", message: "This mood no longer exists." };
  if (String(formData.get("confirm_text") ?? "").trim() !== mood.slug) return { status: "error", message: "Type the slug exactly to confirm." };
  const { data: gone, error } = await supabase.from("moods").delete().eq("id", id).select("id").maybeSingle();
  if (error) return { status: "error", message: userMessage(error) };
  if (!gone) return { status: "error", message: "This mood no longer exists, or you can't delete it." };
  if (mood.status === "published" || mood.status === "archived") await queueRevalidate(supabase, moodPaths(mood.slug));
  revalidatePath("/admin/moods");
  redirect("/admin/moods?deleted=1");
}

// ---------------------------------------------------------------------------
// Picks (mood_items): child rows with a Live switch (PRD 8.12 item row)
// ---------------------------------------------------------------------------

const ITEM_FIELDS = ["movie_id", "blurb", "sponsor_name"];
const DUPLICATE = "This movie is already a pick for this mood. Edit that pick instead";

const itemSchema = z
  .object({
    movie_id: z.uuid({ message: "Choose the movie or series" }),
    blurb: z.string().trim().min(40, "Use at least 40 characters").max(280, "Use at most 280 characters"),
    is_sponsored: z.boolean(),
    sponsor_name: z.string().trim().max(80, "Use at most 80 characters").transform((v) => v || null),
  })
  .superRefine((v, ctx) => {
    if (v.is_sponsored && (!v.sponsor_name || v.sponsor_name.length < 2)) ctx.addIssue({ code: "custom", path: ["sponsor_name"], message: "Name the sponsor" });
  })
  .transform((v) => ({ ...v, sponsor_name: v.is_sponsored ? v.sponsor_name : null }));

function ids(formData: FormData) {
  const moodId = String(formData.get("mood_id") ?? "");
  const id = String(formData.get("id") ?? "");
  return {
    moodId: z.uuid().safeParse(moodId).success ? moodId : null,
    id: id && z.uuid().safeParse(id).success ? id : null,
    badId: Boolean(id) && !z.uuid().safeParse(id).success,
  };
}

const editorPath = (moodId: string) => `/admin/moods/${moodId}`;

async function loadMood(supabase: Supabase, id: string) {
  const { data } = await supabase.from("moods").select("id, name, slug, status").eq("id", id).maybeSingle();
  return data as { id: string; name: string; slug: string; status: string } | null;
}

async function refreshMood(supabase: Supabase, mood: { slug: string; status: string }) {
  if (mood.status === "published") await queueRevalidate(supabase, moodPaths(mood.slug));
}

export async function saveMoodItem(_prev: FormState, formData: FormData): Promise<FormState> {
  const at = Date.now();
  if (!(await getStaff())) return { ...NOT_STAFF, at };
  const { moodId, id, badId } = ids(formData);
  if (!moodId || badId) return { status: "error", message: "Unknown mood or pick.", at };
  const values = { ...formValues(formData, ITEM_FIELDS), is_sponsored: formData.get("is_sponsored") === "on" ? "on" : "" };
  const parsed = itemSchema.safeParse({ ...values, is_sponsored: values.is_sponsored === "on" });
  if (!parsed.success) return { status: "error", message: "Please fix the errors below.", fieldErrors: zodFieldErrors(parsed.error), values, at };
  const supabase = await createClient();
  const mood = await loadMood(supabase, moodId);
  if (!mood) return { status: "error", message: "This mood no longer exists.", at };

  let wasLive = false;
  if (id) {
    const { data, error } = await supabase.from("mood_items").update(parsed.data).eq("id", id).eq("mood_id", moodId).select("is_live").maybeSingle();
    if (error) return { status: "error", message: error.code === "23505" ? DUPLICATE : userMessage(error), values, at };
    if (!data) return { status: "error", message: "This pick no longer exists.", values, at };
    wasLive = Boolean(data.is_live);
  } else {
    const { data: last } = await supabase.from("mood_items").select("position").eq("mood_id", moodId).order("position", { ascending: false }).limit(1).maybeSingle();
    const position = ((last?.position as number | undefined) ?? -1) + 1;
    const { error } = await supabase.from("mood_items").insert({ ...parsed.data, mood_id: moodId, position, is_live: false });
    if (error) return { status: "error", message: error.code === "23505" ? DUPLICATE : userMessage(error), values, at };
  }
  if (wasLive) await refreshMood(supabase, mood);
  revalidatePath(editorPath(moodId));
  revalidatePath("/admin/moods");
  if (id) redirect(`${editorPath(moodId)}?item_saved=1#picks-heading`);
  return { status: "success", message: "Pick added as pending. Publish it to show it on the mood page.", at };
}

export async function setMoodItemLive(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getStaff())) return NOT_STAFF;
  const { moodId, id } = ids(formData);
  if (!moodId || !id) return { status: "error", message: "Unknown pick." };
  const live = formData.get("live") === "1";
  const supabase = await createClient();
  const mood = await loadMood(supabase, moodId);
  if (!mood) return { status: "error", message: "This mood no longer exists." };
  const { data, error } = await supabase.from("mood_items").update({ is_live: live }).eq("id", id).eq("mood_id", moodId).select("id").maybeSingle();
  if (error) return { status: "error", message: userMessage(error) };
  if (!data) return { status: "error", message: "This pick no longer exists." };
  await logEvent(supabase, live ? "live_rows" : "unpublish_rows", "moods", moodId, `${live ? "Published" : "Unpublished"} 1 pick in ${mood.name}`);
  await refreshMood(supabase, mood);
  revalidatePath(editorPath(moodId));
  revalidatePath("/admin/moods");
  return { status: "success", message: live ? "Pick published." : "Pick unpublished." };
}

export async function publishPendingMoodItems(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getStaff())) return NOT_STAFF;
  const { moodId } = ids(formData);
  const rowIds = String(formData.get("ids") ?? "").split(",").filter((v) => z.uuid().safeParse(v).success);
  if (!moodId || rowIds.length === 0) return { status: "error", message: "There are no pending picks to publish." };
  const supabase = await createClient();
  const mood = await loadMood(supabase, moodId);
  if (!mood) return { status: "error", message: "This mood no longer exists." };
  const { data, error } = await supabase.from("mood_items").update({ is_live: true }).in("id", rowIds).eq("mood_id", moodId).eq("is_live", false).select("id");
  if (error) return { status: "error", message: userMessage(error) };
  const n = (data ?? []).length;
  if (n === 0) return { status: "error", message: "These picks were already published, or were removed. Reload the page." };
  await logEvent(supabase, "live_rows", "moods", moodId, `Published ${n} ${n === 1 ? "pick" : "picks"} in ${mood.name}`);
  await refreshMood(supabase, mood);
  revalidatePath(editorPath(moodId));
  revalidatePath("/admin/moods");
  const note = mood.status !== "published" ? " The mood page itself is still a draft: publish it above once it has 5 live picks." : "";
  return { status: "success", message: `Published ${n} ${n === 1 ? "pick" : "picks"}.${note}` };
}

/** Move a pick up or down; positions are rewritten 0..n-1. */
export async function moveMoodItem(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getStaff())) return NOT_STAFF;
  const { moodId, id } = ids(formData);
  if (!moodId || !id) return { status: "error", message: "Unknown pick." };
  const up = formData.get("direction") === "up";
  const supabase = await createClient();
  const { data: list, error } = await supabase.from("mood_items").select("id, is_live").eq("mood_id", moodId).order("position").order("created_at");
  if (error) return { status: "error", message: userMessage(error) };
  const order = (list ?? []).map((r) => r.id as string);
  const i = order.indexOf(id);
  const j = up ? i - 1 : i + 1;
  if (i === -1 || j < 0 || j >= order.length) return { status: "success" };
  [order[i], order[j]] = [order[j], order[i]];
  for (let k = 0; k < order.length; k++) {
    const { error: e } = await supabase.from("mood_items").update({ position: k }).eq("id", order[k]).eq("mood_id", moodId);
    if (e) return { status: "error", message: userMessage(e) };
  }
  if ((list ?? []).some((r) => r.is_live)) {
    const mood = await loadMood(supabase, moodId);
    if (mood) await refreshMood(supabase, mood);
  }
  revalidatePath(editorPath(moodId));
  return { status: "success" };
}

export async function deleteMoodItem(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getStaff())) return NOT_STAFF;
  const { moodId, id } = ids(formData);
  if (!moodId || !id) return { status: "error", message: "Unknown pick." };
  const supabase = await createClient();
  const mood = await loadMood(supabase, moodId);
  const { data, error } = await supabase.from("mood_items").delete().eq("id", id).eq("mood_id", moodId).select("is_live").maybeSingle();
  if (error) return { status: "error", message: userMessage(error) };
  if (!data) return { status: "error", message: "This pick no longer exists." };
  if (data.is_live && mood) await refreshMood(supabase, mood);
  revalidatePath(editorPath(moodId));
  revalidatePath("/admin/moods");
  return { status: "success", message: "Pick removed." };
}
