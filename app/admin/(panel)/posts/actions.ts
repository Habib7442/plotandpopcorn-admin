"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getAdminForAction, getStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { userMessage } from "@/lib/errors";
import { zodFieldErrors, type FormState } from "@/lib/form";
import { formatIST, istToIso, isIsoDate, isTime, todayIST } from "@/lib/format";
import { readRows } from "@/lib/admin/rows";
import { optionalSlug } from "@/lib/admin/slug";
import { checklistFor, nextStatus, readIntent, SUCCESS_TEXT, type Status } from "@/lib/admin/intent";
import { fail, hardFailures, hostAllowed, markdownChecks, pass, seoChecks, warn, wordCount, type Check } from "@/lib/admin/checks";
import {
  createPreviewLink,
  liveUrl,
  optionalUuid,
  parseSourceRows,
  publicPath,
  queueRevalidate,
  resolveSources,
  revokePreviewLinks,
  seoSchema,
  slugTaken,
  syncChildren,
  uniqueSlug,
} from "@/lib/admin/editor";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max.toLocaleString("en-IN")} characters`)
    .transform((v) => v || null);

const schema = z.object({
  title: z.string().trim().min(10, "Use at least 10 characters").max(70, "Use at most 70 characters"),
  slug: optionalSlug,
  category_id: z.uuid({ message: "Choose a category" }),
  answer_line: optionalText(220),
  excerpt: optionalText(300),
  body_md: z.string().max(100_000, "The body is too long (over 100,000 characters)"),
  top_embed_url: z
    .string()
    .trim()
    .refine((v) => v === "" || /^https:\/\/[^\s/]+\.[^\s]+$/.test(v), "Enter a full https:// address, or leave it empty")
    .transform((v) => v || null),
  language: z.string().trim().min(2).max(10),
  featured: z.boolean(),
  author_name: z.string().trim().min(2, "Use at least 2 characters").max(80, "Use at most 80 characters"),
  verdict_md: optionalText(280),
  where_to_watch_note: optionalText(120),
  cover_media_id: optionalUuid("Choose an image from the list"),
  ai_assisted: z.boolean(),
  ai_note: optionalText(160),
  ig_caption: optionalText(2200),
  reel_outline: optionalText(1000),
  og_image_id: optionalUuid("Choose an image from the list"),
  schema_type: z.enum(["NewsArticle", "Article"], { message: "Choose a schema type" }),
  ...seoSchema,
  publish_date: z.string().trim(),
  publish_time: z.string().trim(),
  material_update: z.boolean(),
  is_correction: z.boolean(),
  correction_note: z.string().trim().max(300, "Use at most 300 characters"),
});

const isUuid = (v: string | undefined | null) => Boolean(v && z.uuid().safeParse(v).success);

async function context(supabase: Supabase, categoryId: string) {
  const [{ data: settings }, { data: category }] = await Promise.all([
    supabase.from("site_settings").select("embed_allowlist, require_cover_or_embed, enabled_languages").maybeSingle(),
    supabase.from("categories").select("id, name, slug, requires_movie, min_words").eq("id", categoryId).maybeSingle(),
  ]);
  return {
    allowlist: (settings?.embed_allowlist as string[] | undefined) ?? [],
    requireVisual: (settings?.require_cover_or_embed as boolean | undefined) ?? true,
    languages: (settings?.enabled_languages as string[] | undefined) ?? ["en"],
    category: category as { id: string; name: string; slug: string; requires_movie: boolean; min_words: number } | null,
  };
}

/** PRD 8.3: create or edit a post. One action for every action-bar button. */
export async function savePost(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await getStaff();
  if (!me) return { status: "error", message: "Your session has ended. Sign in again." };
  const intent = readIntent(formData);
  const autosave = intent === "autosave";
  const id = String(formData.get("id") ?? "");
  if (id && !isUuid(id)) return { status: "error", message: "Unknown post." };
  const supabase = await createClient();
  const at = Date.now();

  if (intent === "revoke_previews") {
    if (!id) return { status: "error", message: "Save the post first." };
    try {
      const n = await revokePreviewLinks(supabase, "post", id);
      return { status: "success", message: n ? `Revoked ${n} preview link(s).` : "There were no active preview links.", at };
    } catch (e) {
      return { status: "error", message: userMessage(e), at };
    }
  }

  // ---- Fields ----------------------------------------------------------------
  const get = (k: string) => String(formData.get(k) ?? "");
  const parsed = schema.safeParse({
    title: get("title"),
    slug: get("slug"),
    category_id: get("category_id"),
    answer_line: get("answer_line"),
    excerpt: get("excerpt"),
    body_md: get("body_md"),
    top_embed_url: get("top_embed_url"),
    language: get("language") || "en",
    featured: formData.get("featured") === "on",
    author_name: get("author_name"),
    verdict_md: get("verdict_md"),
    where_to_watch_note: get("where_to_watch_note"),
    cover_media_id: get("cover_media_id"),
    ai_assisted: formData.get("ai_assisted") === "on",
    ai_note: get("ai_note"),
    ig_caption: get("ig_caption"),
    reel_outline: get("reel_outline"),
    og_image_id: get("og_image_id"),
    schema_type: get("schema_type") || "NewsArticle",
    seo_title: get("seo_title"),
    meta_description: get("meta_description"),
    canonical_url: get("canonical_url"),
    noindex: formData.get("noindex") === "on",
    publish_date: get("publish_date"),
    publish_time: get("publish_time"),
    material_update: formData.get("material_update") === "on",
    is_correction: formData.get("is_correction") === "on",
    correction_note: get("correction_note"),
  });
  const errors: Record<string, string> = parsed.success ? {} : zodFieldErrors(parsed.error);

  const movieIds = readRows(formData, "post_movies").map((r) => r.movie_id).filter(isUuid);
  const personIds = readRows(formData, "post_people").map((r) => r.person_id).filter(isUuid);
  const moodIds = [...new Set(formData.getAll("mood_ids").map(String).filter(isUuid))];
  const sources = parseSourceRows(readRows(formData, "sources"), "sources");
  Object.assign(errors, sources.errors);

  const ctx = parsed.success ? await context(supabase, parsed.data.category_id) : null;
  if (parsed.success && ctx) {
    if (!ctx.category) errors.category_id = "Choose a category";
    if (!ctx.languages.includes(parsed.data.language)) errors.language = "Choose an enabled language";
    if (parsed.data.top_embed_url && !hostAllowed(parsed.data.top_embed_url, ctx.allowlist)) {
      errors.top_embed_url = `Use an allowed embed site: ${ctx.allowlist.join(", ")}`;
    }
    if (parsed.data.is_correction && parsed.data.correction_note.length < 10) {
      errors.correction_note = "Write the correction note (10 to 300 characters)";
    }
  }
  if (new Set(movieIds).size !== movieIds.length) errors.post_movies = "The same movie is linked twice";

  if (!parsed.success || Object.keys(errors).length || !ctx?.category) {
    if (autosave) return { status: "idle", note: "Autosave paused: some fields have errors. Press Save draft to see them.", at };
    return { status: "error", message: "Please fix the errors below.", fieldErrors: errors, at };
  }
  const data = parsed.data;
  const category = ctx.category;

  // ---- Current row -----------------------------------------------------------
  let current: { status: Status; slug: string; ready_for_review: boolean } | null = null;
  if (id) {
    const { data: row, error } = await supabase.from("posts").select("status, slug, ready_for_review").eq("id", id).maybeSingle();
    if (error) return { status: "error", message: userMessage(error), at };
    if (!row) return { status: "error", message: "This post no longer exists.", at };
    current = row as { status: Status; slug: string; ready_for_review: boolean };
  }
  if (autosave && current?.status !== "draft") return { status: "idle", note: "Autosave is off for live and scheduled posts. Use Update.", at };

  let slug = data.slug;
  if (slug) {
    if (await slugTaken(supabase, "posts", slug, id || undefined)) {
      return { status: "error", message: "Please fix the errors below.", fieldErrors: { slug: "Another post already uses this slug" }, at };
    }
  } else {
    const made = await uniqueSlug(supabase, "posts", data.title, id || undefined);
    if (!made) return { status: "error", message: "Couldn't make a slug from the title. Type one.", fieldErrors: { slug: "Type a slug" }, at };
    slug = made;
  }

  // Schedule time (H12)
  let publishAt: string | null = null;
  if (intent === "check_schedule" || intent === "schedule") {
    const errs: Record<string, string> = {};
    if (!isIsoDate(data.publish_date)) errs.publish_date = "Use YYYY-MM-DD";
    if (!isTime(data.publish_time)) errs.publish_time = "Use HH:MM, 24-hour";
    if (Object.keys(errs).length) return { status: "error", message: "Please fix the errors below.", fieldErrors: errs, at };
    publishAt = istToIso(data.publish_date, data.publish_time);
  }

  // ---- Publish checklist (PRD 12.3) ------------------------------------------
  // Saving a scheduled post changes what goes live later, so its hard checks
  // run too (the database gate has no word count, and it only runs at publish).
  if (intent === "save" && current?.status === "scheduled") {
    const checks = await postChecks(supabase, { id, slug, data, category, requireVisual: ctx.requireVisual, allowlist: ctx.allowlist, movieIds, sources: sources.rows, publishAt: null, which: "publish" });
    const failed = hardFailures(checks);
    if (failed.length) {
      return { status: "error", message: `This post is scheduled, so it must still pass the publish checks: ${failed.map((c) => c.text).join(" ")} Fix them, or Unpublish it first.`, at };
    }
  }

  const which = checklistFor(intent);
  if (which) {
    const checks = await postChecks(supabase, {
      id: id || null,
      slug,
      data,
      category,
      requireVisual: ctx.requireVisual,
      allowlist: ctx.allowlist,
      movieIds,
      sources: sources.rows,
      publishAt,
      which,
    });
    if (intent.startsWith("check_")) return { status: "idle", checks, confirm: which, at };
    if (hardFailures(checks).length) return { status: "error", message: "The checklist has failed checks.", checks, confirm: which, at };
  }

  const next = nextStatus(intent, current?.status ?? null);
  if ("error" in next) return { status: "error", message: next.error, at };
  if (!id && next.status !== "draft") return { status: "error", message: "Save the draft first.", at };

  const row: Record<string, unknown> = {
    title: data.title,
    slug,
    category_id: data.category_id,
    answer_line: data.answer_line,
    excerpt: data.excerpt,
    body_md: data.body_md,
    top_embed_url: data.top_embed_url,
    language: data.language,
    featured: data.featured,
    author_name: data.author_name,
    verdict_md: data.verdict_md,
    where_to_watch_note: data.where_to_watch_note,
    cover_media_id: data.cover_media_id,
    ai_assisted: data.ai_assisted,
    ai_note: data.ai_note,
    ig_caption: data.ig_caption,
    reel_outline: data.reel_outline,
    seo_title: data.seo_title,
    meta_description: data.meta_description,
    og_image_id: data.og_image_id,
    canonical_url: data.canonical_url,
    schema_type: data.schema_type,
    noindex: data.noindex,
  };
  if (intent === "ready") row.ready_for_review = true;
  if (intent === "update" && (data.material_update || data.is_correction)) row.updated_at_public = new Date().toISOString();

  // Public refresh: the new and the old path when the slug changed.
  const wasLive = current?.status === "published";
  const refreshPublic = async () => {
    const paths = [publicPath("posts", slug), "/", "/sitemap.xml", "/news-sitemap.xml"];
    if (current && current.slug !== slug) paths.push(publicPath("posts", current.slug));
    await queueRevalidate(supabase, paths);
  };

  // ---- Save: fields first (status unchanged), child rows, then status ---------
  // Unpublish and Archive take the post off the site first, so an edit that
  // wouldn't pass the publish gate can't block taking it down.
  const takeDown = Boolean(current) && (intent === "unpublish" || intent === "archive");
  if (takeDown) {
    const patch: Record<string, unknown> = { status: next.status };
    if (current!.status === "scheduled") patch.publish_at = null;
    const { error } = await supabase.from("posts").update(patch).eq("id", id);
    if (error) return { status: "error", message: userMessage(error), at };
    if (wasLive) await refreshPublic(); // it is off the site now, whatever happens next
  }

  let postId = id;
  if (!postId) {
    const { data: created, error } = await supabase.from("posts").insert({ ...row, status: "draft" }).select("id").single();
    if (error) {
      if (error.code === "23505") return { status: "error", message: "Please fix the errors below.", fieldErrors: { slug: "Another post already uses this slug" }, at };
      return { status: "error", message: userMessage(error), at };
    }
    postId = created.id as string;
  } else {
    // Only if the status is still what this save was checked against: a save
    // (or autosave) begun on a draft must not overwrite a post published since.
    const expected = takeDown ? next.status : current!.status;
    const { data: updated, error } = await supabase.from("posts").update(row).eq("id", postId).eq("status", expected).select("id").maybeSingle();
    if (error) {
      if (error.code === "23505") return { status: "error", message: "Please fix the errors below.", fieldErrors: { slug: "Another post already uses this slug" }, at };
      return { status: "error", message: userMessage(error), at };
    }
    if (!updated) {
      const { data: still } = await supabase.from("posts").select("status").eq("id", postId).maybeSingle();
      if (still && still.status !== expected) {
        const text = `Not saved: this post is now ${still.status} (someone changed it). Reload the page to see the latest version.`;
        return autosave ? { status: "idle", note: text, at } : { status: "error", message: text, at };
      }
      return { status: "error", message: "This post no longer exists, or you can't edit it.", at };
    }
  }

  const childError = await saveChildren(supabase, postId, movieIds, personIds, moodIds, sources.rows);
  if (childError) {
    if (wasLive && !takeDown) await refreshPublic(); // the live page's main fields did change
    if (!id) redirect(`/admin/posts/${postId}?saved=partial`);
    return { status: "error", message: `The main fields were saved, but: ${childError}`, at };
  }

  if (!id) {
    revalidatePath("/admin/posts");
    redirect(`/admin/posts/${postId}?saved=1`);
  }

  if (current && !takeDown && (next.status !== current.status || publishAt)) {
    const patch: Record<string, unknown> = { status: next.status };
    if (next.status === "scheduled") patch.publish_at = publishAt;
    if (next.status === "draft" && current.status === "scheduled") patch.publish_at = null;
    const { error } = await supabase.from("posts").update(patch).eq("id", postId);
    if (error) {
      if (wasLive) await refreshPublic();
      return { status: "error", message: `Saved, but not ${next.status}: ${userMessage(error)}`, at };
    }
  }

  if (intent === "update" && data.is_correction) {
    const { error } = await supabase.from("corrections").insert({ entity_type: "post", entity_id: postId, note: data.correction_note, is_public: true });
    if (error) return { status: "error", message: `The update is live, but the correction note wasn't saved: ${userMessage(error)}`, at };
  }

  const isLive = next.status === "published";
  if ((wasLive && !takeDown) || isLive) await refreshPublic();

  revalidatePath("/admin/posts");
  revalidatePath(`/admin/posts/${postId}`);
  revalidatePath("/admin");

  if (autosave) {
    const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
    return { status: "idle", note: `Saved at ${time}`, at };
  }
  if (intent === "preview") {
    const url = await createPreviewLink(supabase, "post", postId, publicPath("posts", slug));
    if (!url) return { status: "error", message: "Saved, but the preview link couldn't be created. Ask an admin to check PREVIEW_TOKEN_PEPPER.", at };
    return { status: "success", message: SUCCESS_TEXT.preview, previewUrl: url, at };
  }
  if (intent === "schedule" && publishAt) {
    return { status: "success", message: `Scheduled for ${formatIST(publishAt)}. It goes live within 5 minutes of that time.`, at };
  }
  return { status: "success", message: SUCCESS_TEXT[intent] ?? "Saved.", liveUrl: isLive ? await liveUrl(supabase, "posts", slug) : undefined, at };
}

async function saveChildren(supabase: Supabase, postId: string, movieIds: string[], personIds: string[], moodIds: string[], sources: ReturnType<typeof parseSourceRows>["rows"]): Promise<string | null> {
  // Sources first: insert new rows before deleting removed ones (last-source guard).
  let ids: Map<string, string>;
  try {
    ids = await resolveSources(supabase, sources);
  } catch (e) {
    return `the sources couldn't be added to the library (${userMessage(e)}).`;
  }
  const s = await syncChildren(
    supabase,
    "post_sources",
    "post_id",
    postId,
    sources.map((r, position) => ({ id: r.id, source_id: ids.get(r.url)!, claim: r.claim, checked_on: r.checked_on, position })),
    { matchKey: (r) => `${r.source_id}|${r.claim}` }, // the unique (post_id, source_id, claim)
  );
  if (s.error) {
    if (s.error === "DUPLICATE") return "the same source and claim are listed twice.";
    return userMessage({ message: s.error }, "the sources couldn't be saved.");
  }

  // Linked movies: one primary (the first). Clear the old primary before setting a new one.
  const { data: currentMovies, error: mErr } = await supabase.from("post_movies").select("id, movie_id, is_primary").eq("post_id", postId);
  if (mErr) return "the linked movies couldn't be read.";
  const byMovie = new Map((currentMovies ?? []).map((m) => [m.movie_id as string, m as { id: string; movie_id: string; is_primary: boolean }]));
  const primary = movieIds[0] ?? null;
  const oldPrimary = (currentMovies ?? []).find((m) => m.is_primary);
  if (oldPrimary && oldPrimary.movie_id !== primary) {
    const { error } = await supabase.from("post_movies").update({ is_primary: false }).eq("id", oldPrimary.id);
    if (error) return "the linked movies couldn't be saved.";
  }
  const movieRows = movieIds.map((movie_id) => ({ id: byMovie.get(movie_id)?.id ?? null, movie_id, is_primary: movie_id === primary }));
  const pm = await syncChildren(supabase, "post_movies", "post_id", postId, movieRows);
  if (pm.error) return "the linked movies couldn't be saved.";

  const { data: currentPeople } = await supabase.from("post_people").select("id, person_id").eq("post_id", postId);
  const byPerson = new Map((currentPeople ?? []).map((p) => [p.person_id as string, p.id as string]));
  const pp = await syncChildren(
    supabase,
    "post_people",
    "post_id",
    postId,
    [...new Set(personIds)].map((person_id) => ({ id: byPerson.get(person_id) ?? null, person_id })),
  );
  if (pp.error) return "the linked people couldn't be saved.";

  // Mood tags: add the new ones, remove the unticked ones.
  const { data: currentMoods, error: moErr } = await supabase.from("post_moods").select("id, mood_id").eq("post_id", postId);
  if (moErr) return "the mood tags couldn't be read.";
  const have = new Set((currentMoods ?? []).map((m) => m.mood_id as string));
  const drop = (currentMoods ?? []).filter((m) => !moodIds.includes(m.mood_id as string)).map((m) => m.id as string);
  const add = moodIds.filter((m) => !have.has(m)).map((mood_id) => ({ post_id: postId, mood_id }));
  if (drop.length) {
    const { error } = await supabase.from("post_moods").delete().in("id", drop);
    if (error) return "the mood tags couldn't be saved.";
  }
  if (add.length) {
    const { error } = await supabase.from("post_moods").insert(add);
    if (error) return "the mood tags couldn't be saved.";
  }
  return null;
}

type CheckInput = {
  id: string | null;
  slug: string;
  data: z.infer<typeof schema>;
  category: { name: string; slug: string; requires_movie: boolean; min_words: number };
  requireVisual: boolean;
  allowlist: string[];
  movieIds: string[];
  sources: ReturnType<typeof parseSourceRows>["rows"];
  publishAt: string | null;
  which: "publish" | "update" | "schedule";
};

async function postChecks(supabase: Supabase, c: CheckInput): Promise<Check[]> {
  const { data } = c;
  const checks: Check[] = [];
  checks.push(pass("H1", "Title is 10 to 70 characters."), pass("H2", `Slug ${c.slug} is valid and free.`));
  checks.push(c.sources.length ? pass("H3", `${c.sources.length} source(s).`) : fail("H3", "Add at least one source."));
  const answerLen = data.answer_line?.length ?? 0;
  checks.push(answerLen >= 30 ? pass("H4", "Answer line is 30 to 220 characters.") : fail("H4", "Write the answer line (30 to 220 characters): the news in one sentence with its number and source."));
  const words = wordCount(data.body_md);
  checks.push(
    words >= c.category.min_words
      ? pass("H5", `Body has ${words} words (minimum ${c.category.min_words} for ${c.category.name}).`)
      : fail("H5", `Body has ${words} words; ${c.category.name} needs at least ${c.category.min_words}.`),
  );

  let cover: { width: number; alt_text: string } | null = null;
  if (data.cover_media_id) {
    const { data: m } = await supabase.from("media").select("width, alt_text").eq("id", data.cover_media_id).maybeSingle();
    cover = m as { width: number; alt_text: string } | null;
  }
  if (c.requireVisual) {
    checks.push(cover || data.top_embed_url ? pass("H6", cover ? "Cover image with alt text." : "Top embed is set.") : fail("H6", "Add a cover image or a top embed."));
  }
  if (c.category.requires_movie) {
    checks.push(c.movieIds.length ? pass("H7", "A movie is linked.") : fail("H7", `${c.category.name} posts need a linked movie.`));
  }
  checks.push(...markdownChecks("Body", data.body_md, c.allowlist), ...markdownChecks("Verdict", data.verdict_md, c.allowlist));
  if (data.top_embed_url && !hostAllowed(data.top_embed_url, c.allowlist)) checks.push(fail("H11", "The top embed isn't on an allowed site."));
  if (!checks.some((x) => x.id === "H11")) checks.push(pass("H11", "No raw HTML; embeds are on allowed sites."));
  if (c.which === "schedule") {
    checks.push(c.publishAt && new Date(c.publishAt).getTime() > Date.now() + 60_000 ? pass("H12", `Publish time ${formatIST(c.publishAt)} is in the future.`) : fail("H12", "The publish date and time must be in the future (IST)."));
  }
  if (c.which === "update" && data.is_correction) {
    checks.push(data.correction_note.length >= 10 ? pass("H13", "Correction note is present.") : fail("H13", "Write the public correction note."));
  }

  // Soft checks
  checks.push(...seoChecks(data.seo_title, data.meta_description));
  checks.push(await similarTitleCheck(supabase, data.title, c.id));
  if (!/\[\[movie:[a-z0-9-]+\]\]/.test(data.body_md)) checks.push(warn("S4", "No internal movie link ([[movie:slug]]) in the body."));
  const today = todayIST();
  const stale = c.sources.filter((s) => (Date.parse(today) - Date.parse(s.checked_on)) / 86_400_000 > 3);
  if (stale.length) checks.push(warn("S5", `${stale.length} source(s) were checked more than 3 days ago.`));
  if (c.category.slug === "box-office" && /\d/.test(data.body_md) && !/\b(estimate|estimated|claimed|claims)\b/i.test(`${data.body_md} ${data.answer_line ?? ""}`)) {
    checks.push(warn("S6", 'The body has figures but neither "estimate" nor "claimed". Label box office numbers.'));
  }
  if (c.movieIds.length) {
    const { data: drafts } = await supabase.from("movies").select("title").in("id", c.movieIds).neq("status", "published");
    if (drafts?.length) checks.push(warn("S7", `Linked movie page not public yet: ${drafts.map((d) => d.title).join(", ")}.`));
  }
  if (cover && cover.width < 1200) checks.push(warn("S8", `Cover is ${cover.width}px wide; 1200px or more is recommended.`));
  return checks;
}

/** S3: a published post in the last 14 days with a very similar title. */
async function similarTitleCheck(supabase: Supabase, title: string, id: string | null): Promise<Check> {
  const { data } = await supabase.rpc("admin_search", { p_q: title, p_limit: 10 });
  const hits = ((data ?? []) as { entity_type: string; id: string; title: string; status: string; score: number }[]).filter(
    (r) => r.entity_type === "post" && r.id !== id && r.status === "published" && r.score >= 0.6,
  );
  if (hits.length) {
    const since = new Date(Date.now() - 14 * 86_400_000).toISOString();
    const { data: recent } = await supabase.from("posts").select("title").in("id", hits.map((h) => h.id)).gte("published_at", since).limit(1);
    if (recent?.length) return warn("S3", `A post published in the last 14 days has a very similar title: "${recent[0].title}".`);
  }
  return pass("S3", "No near-duplicate titles in the last 14 days.");
}

/** Admin only; the slug must be typed to go ahead (PRD 8.3 section 12). A live post's URL becomes 410. */
export async function deletePost(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getAdminForAction())) return { status: "error", message: "Only admins can delete posts." };
  const id = String(formData.get("id") ?? "");
  if (!isUuid(id)) return { status: "error", message: "Unknown post." };
  const supabase = await createClient();
  const { data: post } = await supabase.from("posts").select("slug, status").eq("id", id).maybeSingle();
  if (!post) return { status: "error", message: "This post no longer exists." };
  if (String(formData.get("confirm_text") ?? "").trim() !== post.slug) return { status: "error", message: "Type the slug exactly to confirm." };
  const { data: gone, error } = await supabase.from("posts").delete().eq("id", id).select("id").maybeSingle();
  if (error) return { status: "error", message: userMessage(error) };
  if (!gone) return { status: "error", message: "This post no longer exists, or you can't delete it." };
  if (post.status === "published") {
    const path = publicPath("posts", post.slug);
    await supabase.from("redirects").upsert({ from_path: path, to_path: null, code: 410 }, { onConflict: "from_path", ignoreDuplicates: true });
    await queueRevalidate(supabase, [path, "/", "/sitemap.xml", "/news-sitemap.xml"]);
  }
  revalidatePath("/admin/posts");
  revalidatePath("/admin");
  redirect("/admin/posts?deleted=1");
}
