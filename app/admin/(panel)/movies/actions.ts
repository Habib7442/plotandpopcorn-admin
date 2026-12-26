"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getAdminForAction, getStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { userMessage } from "@/lib/errors";
import { zodFieldErrors, type FormState } from "@/lib/form";
import { isIsoDate, todayIST } from "@/lib/format";
import { readRows, readTags } from "@/lib/admin/rows";
import { optionalSlug } from "@/lib/admin/slug";
import { MOVIE_LINKS, readOfficialLinks } from "@/lib/admin/links";
import { checklistFor, nextStatus, readIntent, SUCCESS_TEXT, type Status } from "@/lib/admin/intent";
import { fail, hardFailures, markdownChecks, pass, seoChecks, warn, type Check } from "@/lib/admin/checks";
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
import {
  AVAILABILITY_TYPES,
  CERTIFICATES,
  CREDIT_ROLES,
  GENRES,
  INDUSTRIES,
  KINDS,
  LANGUAGES,
  MOVIE_SOURCE_FIELDS,
  PAGE_STATUSES,
  PRECISIONS,
  RELEASE_STATUSES,
  values,
  youtubeId,
} from "@/lib/movies";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const optionalInt = (min: number, max: number, message: string) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || (/^\d+$/.test(v) && Number(v) >= min && Number(v) <= max), message)
    .transform((v) => (v === "" ? null : Number(v)));

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max.toLocaleString("en-IN")} characters`)
    .transform((v) => v || null);

function schemaFor() {
  const maxYear = new Date().getFullYear() + 5;
  return z
    .object({
      title: z.string().trim().min(1, "Enter a title").max(150, "Use at most 150 characters"),
      original_title: optionalText(150),
      slug: optionalSlug,
      kind: z.enum(values(KINDS), { message: "Choose a kind" }),
      year: z
        .string()
        .trim()
        .refine((v) => /^\d{4}$/.test(v) && Number(v) >= 1900 && Number(v) <= maxYear, `Enter a year from 1900 to ${maxYear}`)
        .transform(Number),
      industry: z.enum(values(INDUSTRIES), { message: "Choose an industry" }),
      original_language: z.enum(values(LANGUAGES), { message: "Choose the original language" }),
      synopsis_md: optionalText(800),
      release_date_india: z
        .string()
        .trim()
        .refine((v) => v === "" || isIsoDate(v), "Use YYYY-MM-DD")
        .transform((v) => v || null),
      release_date_precision: z.enum(values(PRECISIONS), { message: "Choose a precision" }),
      release_status: z.enum(values(RELEASE_STATUSES), { message: "Choose a release status" }),
      runtime_minutes: optionalInt(1, 400, "Enter 1 to 400 minutes, or leave it empty"),
      certificate: z
        .string()
        .refine((v) => v === "" || values(CERTIFICATES).includes(v), "Choose a certificate")
        .transform((v) => v || null),
      season_count: optionalInt(1, 100, "Enter a number of seasons, or leave it empty"),
      poster_media_id: optionalUuid("Choose an image from the list"),
      backdrop_media_id: optionalUuid("Choose an image from the list"),
      trailer_url: z
        .string()
        .trim()
        .refine((v) => v === "" || youtubeId(v) !== null, "Use a YouTube link to the trailer (https://www.youtube.com/watch?v=…)")
        .transform((v) => v || null),
      verdict_md: optionalText(400),
      tracker_status: z.enum(values(PAGE_STATUSES)),
      tracker_intro_md: optionalText(1000),
      roundup_status: z.enum(values(PAGE_STATUSES)),
      roundup_intro_md: optionalText(1000),
      tracker_seo_title: z.string().trim().max(60, "Use at most 60 characters").transform((v) => v || null),
      tracker_meta_description: z.string().trim().max(160, "Use at most 160 characters").transform((v) => v || null),
      roundup_seo_title: z.string().trim().max(60, "Use at most 60 characters").transform((v) => v || null),
      roundup_meta_description: z.string().trim().max(160, "Use at most 160 characters").transform((v) => v || null),
      imdb_id: z
        .string()
        .trim()
        .refine((v) => v === "" || /^tt\d{7,9}$/.test(v), "Use an IMDb id like tt1234567")
        .transform((v) => v || null),
      tmdb_id: optionalInt(1, 2_000_000_000, "Enter a TMDB number, or leave it empty"),
      og_image_id: optionalUuid("Choose an image from the list"),
      schema_type: z.enum(["Movie", "TVSeries"], { message: "Choose a schema type" }),
      ...seoSchema,
    })
    .superRefine((v, ctx) => {
      if (v.release_date_precision === "day" && !v.release_date_india) {
        ctx.addIssue({ code: "custom", path: ["release_date_india"], message: "Enter the date, or choose a precision other than Exact day" });
      }
      if (v.season_count !== null && v.kind !== "series") {
        ctx.addIssue({ code: "custom", path: ["season_count"], message: "Seasons are for series only" });
      }
    });
}

const creditSchema = z.object({
  id: z.string().optional(),
  person_id: z.uuid({ message: "Choose a person" }),
  role: z.enum(values(CREDIT_ROLES), { message: "Choose a role" }),
  character_name: optionalText(120),
  billing_order: z
    .string()
    .trim()
    .refine((v) => v === "" || (/^\d+$/.test(v) && Number(v) <= 1000), "Enter 0 to 1000")
    .transform((v) => (v === "" ? 100 : Number(v))),
});

const availabilitySchema = z
  .object({
    id: z.string().optional(),
    platform_id: optionalUuid("Choose a platform"),
    type: z.enum(values(AVAILABILITY_TYPES), { message: "Choose a type" }),
    region: z
      .string()
      .trim()
      .toUpperCase()
      .transform((v) => v || "IN")
      .refine((v) => /^[A-Z]{2}$/.test(v), "Use a two-letter country code, for example IN"),
    title_url: z
      .string()
      .trim()
      .refine((v) => v === "" || /^https:\/\/[^\s/]+\.[^\s]+$/.test(v), "Enter a full https:// address, or leave it empty")
      .transform((v) => v || null),
    verified_on: z.string().trim().refine(isIsoDate, "Use YYYY-MM-DD"),
    source_id: optionalUuid("Choose a source from the list"),
    is_live: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.type !== "theatre" && !v.platform_id) ctx.addIssue({ code: "custom", path: ["platform_id"], message: "Choose a platform" });
  });

function rowErrors(prefix: string, i: number, error: z.ZodError, into: Record<string, string>) {
  for (const issue of error.issues) {
    const key = `${prefix}[${i}].${issue.path.join(".")}`;
    if (!into[key]) into[key] = issue.message;
  }
}

const isUuid = (v: string | undefined) => Boolean(v && z.uuid().safeParse(v).success);

// Natural keys of child rows (the credits one matches the movie_credits_unique index).
const creditKey = (r: Record<string, unknown>) => `${r.person_id}|${r.role}|${r.character_name ?? ""}`;
const availabilityKey = (r: Record<string, unknown>) => `${r.platform_id ?? ""}|${r.type}|${r.region}`;
const movieSourceKey = (r: Record<string, unknown>) => `${r.source_id}|${r.field}|${r.claim}`;

async function settings(supabase: Supabase) {
  const { data } = await supabase.from("site_settings").select("embed_allowlist").maybeSingle();
  return { allowlist: (data?.embed_allowlist as string[] | undefined) ?? [] };
}

/** PRD 8.5: create or edit a movie or series, with credits, availability and sources. */
export async function saveMovie(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await getStaff();
  if (!me) return { status: "error", message: "Your session has ended. Sign in again." };
  const intent = readIntent(formData);
  const id = String(formData.get("id") ?? "");
  if (id && !isUuid(id)) return { status: "error", message: "Unknown movie." };
  const supabase = await createClient();
  const at = Date.now();

  if (intent === "revoke_previews") {
    if (!id) return { status: "error", message: "Save the movie first." };
    try {
      const n = await revokePreviewLinks(supabase, "movie", id);
      return { status: "success", message: n ? `Revoked ${n} preview link(s).` : "There were no active preview links.", at };
    } catch (e) {
      return { status: "error", message: userMessage(e), at };
    }
  }

  // ---- Main fields ---------------------------------------------------------
  const get = (k: string) => String(formData.get(k) ?? "");
  const parsed = schemaFor().safeParse({
    title: get("title"),
    original_title: get("original_title"),
    slug: get("slug"),
    kind: get("kind"),
    year: get("year"),
    industry: get("industry"),
    original_language: get("original_language"),
    synopsis_md: get("synopsis_md"),
    release_date_india: get("release_date_india"),
    release_date_precision: get("release_date_precision"),
    release_status: get("release_status"),
    runtime_minutes: get("runtime_minutes"),
    certificate: get("certificate"),
    season_count: get("season_count"),
    poster_media_id: get("poster_media_id"),
    backdrop_media_id: get("backdrop_media_id"),
    trailer_url: get("trailer_url"),
    verdict_md: get("verdict_md"),
    tracker_status: get("tracker_status") || "draft",
    tracker_intro_md: get("tracker_intro_md"),
    roundup_status: get("roundup_status") || "draft",
    roundup_intro_md: get("roundup_intro_md"),
    tracker_seo_title: get("tracker_seo_title"),
    tracker_meta_description: get("tracker_meta_description"),
    roundup_seo_title: get("roundup_seo_title"),
    roundup_meta_description: get("roundup_meta_description"),
    imdb_id: get("imdb_id"),
    tmdb_id: get("tmdb_id"),
    og_image_id: get("og_image_id"),
    schema_type: get("schema_type") || "Movie",
    seo_title: get("seo_title"),
    meta_description: get("meta_description"),
    canonical_url: get("canonical_url"),
    noindex: formData.get("noindex") === "on",
  });
  const errors: Record<string, string> = parsed.success ? {} : zodFieldErrors(parsed.error);
  const links = readOfficialLinks(formData, MOVIE_LINKS);
  Object.assign(errors, links.errors);

  const languages = formData.getAll("languages").map(String).filter((v) => values(LANGUAGES).includes(v));
  const genres = formData.getAll("genres").map(String).filter((v) => values(GENRES).includes(v));
  const production_houses = readTags(formData.get("production_houses"), 20, 120);

  // ---- Credits ---------------------------------------------------------------
  const credits: { id: string | null; person_id: string; role: string; character_name: string | null; billing_order: number }[] = [];
  readRows(formData, "credits").forEach((raw, i) => {
    if (!raw.person_id && !raw.id && !raw.character_name) return; // empty new row
    const r = creditSchema.safeParse({ person_id: "", role: "", character_name: "", billing_order: "", ...raw });
    if (!r.success) return rowErrors("credits", i, r.error, errors);
    const credit = { ...r.data, id: isUuid(r.data.id) ? r.data.id! : null, character_name: r.data.role === "actor" ? r.data.character_name : null };
    // Checked here, before anything is saved (the database would refuse it later).
    if (credits.some((c) => creditKey(c) === creditKey(credit))) {
      errors[`credits[${i}].person_id`] = "This person is already listed with the same role and character";
      return;
    }
    credits.push(credit);
  });

  // ---- Availability ----------------------------------------------------------
  const { data: platformRows } = await supabase.from("platforms").select("id, name, website_domain");
  const platforms = new Map((platformRows ?? []).map((p) => [p.id as string, p as { id: string; name: string; website_domain: string | null }]));
  const availability: { id: string | null; platform_id: string | null; type: string; region: string; title_url: string | null; verified_on: string; source_id: string | null; is_live: boolean }[] = [];
  readRows(formData, "availability").forEach((raw, i) => {
    const r = availabilitySchema.safeParse({ platform_id: "", type: "", region: "", title_url: "", source_id: "", ...raw, verified_on: raw.verified_on?.trim() || todayIST(), is_live: raw.is_live === "on" });
    if (!r.success) return rowErrors("availability", i, r.error, errors);
    const row = { ...r.data, id: isUuid(r.data.id) ? r.data.id! : null, platform_id: r.data.type === "theatre" ? null : r.data.platform_id };
    if (row.platform_id && !platforms.has(row.platform_id)) {
      errors[`availability[${i}].platform_id`] = "Choose a platform";
      return;
    }
    const platform = row.platform_id ? platforms.get(row.platform_id) : null;
    if (row.title_url && platform?.website_domain) {
      const host = new URL(row.title_url).hostname.toLowerCase();
      const domain = platform.website_domain.toLowerCase().replace(/^www\./, "");
      if (host !== domain && !host.endsWith(`.${domain}`)) {
        errors[`availability[${i}].title_url`] = `Use a link on ${domain}`;
        return;
      }
    }
    availability.push(row);
  });

  // ---- Sources for movie facts ---------------------------------------------
  const sourceRows = parseSourceRows(readRows(formData, "movie_sources"), "movie_sources", values(MOVIE_SOURCE_FIELDS));
  Object.assign(errors, sourceRows.errors);

  if (!parsed.success || Object.keys(errors).length) {
    return { status: "error", message: "Please fix the errors below.", fieldErrors: errors, at };
  }
  const data = parsed.data;

  // ---- Current row -----------------------------------------------------------
  let current: { status: Status; slug: string } | null = null;
  if (id) {
    const { data: row, error } = await supabase.from("movies").select("status, slug").eq("id", id).maybeSingle();
    if (error) return { status: "error", message: userMessage(error), at };
    if (!row) return { status: "error", message: "This movie no longer exists.", at };
    current = row as { status: Status; slug: string };
  }

  let slug = data.slug;
  if (slug) {
    if (await slugTaken(supabase, "movies", slug, id || undefined)) {
      return { status: "error", message: "Please fix the errors below.", fieldErrors: { slug: "Another movie already uses this slug" }, at };
    }
  } else {
    const made = await uniqueSlug(supabase, "movies", `${data.title} ${data.year}`, id || undefined);
    if (!made) return { status: "error", message: "Couldn't make a slug from the title. Type one.", fieldErrors: { slug: "Type a slug" }, at };
    slug = made;
  }

  // ---- Publish checklist (PRD 12.3) ------------------------------------------
  const which = checklistFor(intent);
  if (which) {
    const { allowlist } = await settings(supabase);
    const checks: Check[] = [
      pass("H1", "Title is present and within 150 characters."),
      pass("H2", `Slug ${slug} is valid and free.`),
    ];
    if (data.release_date_precision === "day") {
      checks.push(
        sourceRows.rows.some((s) => s.field === "release_date")
          ? pass("H3", "The exact release date has a source.")
          : fail("H3", "Add a source with Field = Release date (the release date is an exact day)."),
      );
    }
    const synopsisLen = data.synopsis_md?.length ?? 0;
    checks.push(
      synopsisLen >= 40 ? pass("H8", "Synopsis is present.") : fail("H8", synopsisLen ? "Synopsis needs at least 40 characters." : "Add a synopsis (40 to 800 characters)."),
      ...markdownChecks("Synopsis", data.synopsis_md, allowlist),
      ...markdownChecks("Should you watch?", data.verdict_md, allowlist),
      ...markdownChecks("Box office intro", data.tracker_intro_md, allowlist),
      ...markdownChecks("Roundup intro", data.roundup_intro_md, allowlist),
      ...seoChecks(data.seo_title, data.meta_description),
    );
    if (!data.poster_media_id) checks.push(warn("S8", "No poster yet."));
    if (credits.length === 0) checks.push(warn("S9", "No cast or crew yet."));
    if (intent.startsWith("check_")) return { status: "idle", checks, confirm: which, at };
    if (hardFailures(checks).length) return { status: "error", message: "The checklist has failed checks.", checks, confirm: which, at };
  }

  const next = nextStatus(intent, current?.status ?? null);
  if ("error" in next) return { status: "error", message: next.error, at };
  if (!id && next.status !== "draft") return { status: "error", message: "Save the draft first.", at };

  const row = {
    title: data.title,
    original_title: data.original_title,
    slug,
    kind: data.kind,
    year: data.year,
    industry: data.industry,
    original_language: data.original_language,
    languages,
    genres,
    synopsis_md: data.synopsis_md,
    release_date_india: data.release_date_india,
    release_date_precision: data.release_date_precision,
    release_status: data.release_status,
    runtime_minutes: data.runtime_minutes,
    certificate: data.certificate,
    season_count: data.kind === "series" ? data.season_count : null,
    production_houses,
    poster_media_id: data.poster_media_id,
    backdrop_media_id: data.backdrop_media_id,
    trailer_url: data.trailer_url,
    trailer_youtube_id: data.trailer_url ? youtubeId(data.trailer_url) : null,
    official_links: links.links,
    verdict_md: data.verdict_md,
    tracker_status: data.tracker_status,
    tracker_intro_md: data.tracker_intro_md,
    roundup_status: data.roundup_status,
    roundup_intro_md: data.roundup_intro_md,
    tracker_seo_title: data.tracker_seo_title,
    tracker_meta_description: data.tracker_meta_description,
    roundup_seo_title: data.roundup_seo_title,
    roundup_meta_description: data.roundup_meta_description,
    imdb_id: data.imdb_id,
    tmdb_id: data.tmdb_id,
    seo_title: data.seo_title,
    meta_description: data.meta_description,
    og_image_id: data.og_image_id,
    canonical_url: data.canonical_url,
    schema_type: data.schema_type,
    noindex: data.noindex,
    // "Material update" on a live movie moves the public dateModified.
    ...(intent === "update" && formData.get("material_update") === "on" ? { content_updated_at: new Date().toISOString() } : {}),
  };

  // ---- Save: fields first (status unchanged), then child rows, then status --
  let movieId = id;
  if (!movieId) {
    const { data: created, error } = await supabase.from("movies").insert({ ...row, status: "draft" }).select("id").single();
    if (error) {
      if (error.code === "23505") return { status: "error", message: "Please fix the errors below.", fieldErrors: { slug: "Another movie already uses this slug" }, at };
      return { status: "error", message: userMessage(error), at };
    }
    movieId = created.id as string;
  } else {
    const { data: updated, error } = await supabase.from("movies").update(row).eq("id", movieId).select("id").maybeSingle();
    if (error) {
      if (error.code === "23505") return { status: "error", message: "Please fix the errors below.", fieldErrors: { slug: "Another movie already uses this slug" }, at };
      return { status: "error", message: userMessage(error), at };
    }
    if (!updated) return { status: "error", message: "This movie no longer exists, or you can't edit it.", at };
  }

  // Public refresh: the new and the old path when the slug changed.
  const wasLive = current?.status === "published";
  const refreshPublic = async () => {
    const slugs = current && current.slug !== slug ? [slug, current.slug] : [slug];
    const paths = slugs.flatMap((s) => [publicPath("movies", s), `/box-office/${s}`, `/reviews/${s}`]);
    await queueRevalidate(supabase, [...paths, "/", "/box-office", "/reviews", "/sitemap.xml"]);
  };

  const childError = await saveChildren(supabase, movieId, credits, availability, sourceRows.rows, me.role === "admin");
  if (childError) {
    if (wasLive) await refreshPublic(); // the live page's main fields did change
    revalidatePath("/admin/movies");
    if (!id) {
      // Keep the editor (and every typed row) on screen; the next save edits this movie.
      return {
        status: "error",
        message: `The movie was saved as a draft, but: ${childError} Fix it and save again.`,
        savedId: movieId,
        link: { href: `/admin/movies/${movieId}`, label: "Open the saved movie" },
        at,
      };
    }
    revalidatePath(`/admin/movies/${movieId}`);
    return { status: "error", message: `The main fields were saved, but: ${childError}`, at };
  }

  if (!id) {
    revalidatePath("/admin/movies");
    redirect(`/admin/movies/${movieId}?saved=1`);
  }

  if (current && next.status !== current.status) {
    const { error } = await supabase.from("movies").update({ status: next.status }).eq("id", movieId);
    if (error) {
      if (wasLive) await refreshPublic();
      return { status: "error", message: `Saved, but the status didn't change: ${userMessage(error)}`, at };
    }
  }

  const isLive = next.status === "published";
  if (wasLive || isLive) await refreshPublic();

  revalidatePath("/admin/movies");
  revalidatePath(`/admin/movies/${movieId}`);
  // Saved from the New movie page after an earlier partial save: move to its edit page.
  if (formData.get("was_new") === "1" && intent !== "preview") redirect(`/admin/movies/${movieId}?saved=1`);

  if (intent === "preview") {
    const url = await createPreviewLink(supabase, "movie", movieId, publicPath("movies", slug));
    if (!url) return { status: "error", message: "Saved, but the preview link couldn't be created. Try again.", at };
    return { status: "success", message: SUCCESS_TEXT.preview, previewUrl: url, at };
  }
  return { status: "success", message: SUCCESS_TEXT[intent] ?? "Saved.", liveUrl: isLive ? await liveUrl(supabase, "movies", slug) : undefined, at };
}

async function saveChildren(
  supabase: Supabase,
  movieId: string,
  credits: { id: string | null; person_id: string; role: string; character_name: string | null; billing_order: number }[],
  availability: { id: string | null; platform_id: string | null; type: string; region: string; title_url: string | null; verified_on: string; source_id: string | null; is_live: boolean }[],
  sources: ReturnType<typeof parseSourceRows>["rows"],
  isAdmin: boolean,
): Promise<string | null> {
  const c = await syncChildren(supabase, "movie_credits", "movie_id", movieId, credits, { matchKey: creditKey });
  if (c.error) return c.error === "DUPLICATE" ? "the same person is listed twice with the same role and character." : "the cast and crew couldn't be saved.";

  const a = await syncChildren(supabase, "availability", "movie_id", movieId, availability, { canDelete: isAdmin, matchKey: availabilityKey });
  if (a.error) {
    if (a.error === "CANT_DELETE") return "only admins can remove saved Where to watch rows. Untick Live instead.";
    return "the Where to watch rows couldn't be saved.";
  }

  let ids: Map<string, string>;
  try {
    ids = await resolveSources(supabase, sources);
  } catch (e) {
    return `the sources couldn't be added to the library (${userMessage(e)}).`;
  }
  const s = await syncChildren(
    supabase,
    "movie_sources",
    "movie_id",
    movieId,
    sources.map((r, position) => ({ id: r.id, source_id: ids.get(r.url)!, field: r.field!, claim: r.claim, checked_on: r.checked_on, position })),
    { matchKey: movieSourceKey },
  );
  if (s.error) return "the sources couldn't be saved.";
  return null;
}

/** Admin only, with the slug typed to confirm. Refused while posts link it. */
export async function deleteMovie(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getAdminForAction())) return { status: "error", message: "Only admins can delete movies." };
  const id = String(formData.get("id") ?? "");
  if (!isUuid(id)) return { status: "error", message: "Unknown movie." };
  const supabase = await createClient();
  const { data: movie } = await supabase.from("movies").select("slug, status").eq("id", id).maybeSingle();
  if (!movie) return { status: "error", message: "This movie no longer exists." };
  if (String(formData.get("confirm_text") ?? "").trim() !== movie.slug) return { status: "error", message: "Type the slug exactly to confirm." };
  const { count, error: countError } = await supabase.from("post_movies").select("id", { count: "exact", head: true }).eq("movie_id", id);
  if (countError) return { status: "error", message: `Couldn't check for linked posts: ${userMessage(countError)}` };
  if ((count ?? 0) > 0) return { status: "error", message: `${count} post(s) link this movie. Unlink them first, or archive the movie.` };
  const { data: gone, error } = await supabase.from("movies").delete().eq("id", id).select("id").maybeSingle();
  if (error) {
    if (error.code === "23503") return { status: "error", message: "Something still links this movie. Archive it instead." };
    return { status: "error", message: userMessage(error) };
  }
  if (!gone) return { status: "error", message: "This movie no longer exists, or you can't delete it." };
  if (movie.status === "published") await queueRevalidate(supabase, [publicPath("movies", movie.slug), "/", "/sitemap.xml"]);
  revalidatePath("/admin/movies");
  redirect("/admin/movies?deleted=1");
}
