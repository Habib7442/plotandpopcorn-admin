"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getAdminForAction, getStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { userMessage } from "@/lib/errors";
import { formValues, type FormState } from "@/lib/form";
import { normalizeSourceUrl } from "@/lib/sources";
import { truthy } from "@/lib/admin/csv";
import type { PasteState } from "@/lib/admin/paste";
import { queueRevalidate } from "@/lib/admin/editor";
import { OTT_HEADER, OTT_LANGUAGES, OTT_PRECISIONS, OTT_TYPES, isDate, ottWeekStart, sitePaths } from "@/lib/admin/release";
import { logEvent, ottSourceError, pickedOrNewSource, runPaste } from "@/lib/admin/release-db";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const FIELDS = ["movie_id", "platform_id", "release_date", "date_precision", "release_type", "season_number", "note", "new_source_url", "new_source_publisher", "new_source_type"];
const TYPE_VALUES = OTT_TYPES.map((t) => t.value) as string[];
const PRECISION_VALUES = OTT_PRECISIONS.map((t) => t.value) as string[];

type OttRef = { movie_id: string; release_date: string | null; date_precision: string; is_live: boolean };

/** Public pages an OTT row appears on. */
async function refreshOtt(supabase: Supabase, rows: OttRef[]) {
  const movieIds = [...new Set(rows.map((r) => r.movie_id))];
  const { data } = movieIds.length ? await supabase.from("movies").select("slug").in("id", movieIds) : { data: [] };
  const paths = ["/", "/ott/this-week", "/releases", ...(data ?? []).map((m) => `/movie/${m.slug}`)];
  for (const r of rows) {
    if (!r.release_date) continue;
    if (r.date_precision === "day") paths.push(sitePaths.ottWeek(ottWeekStart(r.release_date)));
    paths.push(sitePaths.releasesMonth(r.release_date.slice(0, 7)));
  }
  await queueRevalidate(supabase, paths);
}

function revalidateAdmin(id?: string) {
  revalidatePath("/admin/ott");
  revalidatePath("/admin/releases");
  revalidatePath("/admin");
  if (id) revalidatePath(`/admin/ott/${id}`);
}

/** PRD 8.10 "Add an OTT release" (and edit). */
export async function saveOtt(_prev: FormState, formData: FormData): Promise<FormState> {
  const at = Date.now();
  if (!(await getStaff())) return { status: "error", message: "Your session ended. Sign in again.", at };
  const id = String(formData.get("id") ?? "");
  if (id && !z.uuid().safeParse(id).success) return { status: "error", message: "Unknown OTT release.", at };
  const values = formValues(formData, FIELDS);
  const languages = formData.getAll("languages").map(String).filter((l) => (OTT_LANGUAGES as readonly string[]).includes(l));
  const confirmed = formData.get("confirmed") === "on";
  const isLive = formData.get("is_live") === "on";
  const errors: Record<string, string> = {};

  if (!z.uuid().safeParse(values.movie_id).success) errors.movie_id = "Choose the movie or series";
  if (!z.uuid().safeParse(values.platform_id).success) errors.platform_id = "Choose a platform";
  const precision = values.date_precision;
  if (!PRECISION_VALUES.includes(precision)) errors.date_precision = "Choose a date precision";
  let releaseDate: string | null = null;
  const rawDate = (values.release_date ?? "").trim();
  if (precision === "day") {
    if (!isDate(rawDate)) errors.release_date = "Use YYYY-MM-DD";
    else releaseDate = rawDate;
  } else if (precision === "month") {
    const month = /^\d{4}-\d{2}$/.test(rawDate) ? rawDate : isDate(rawDate) ? rawDate.slice(0, 7) : null;
    if (!month || !isDate(`${month}-01`)) errors.release_date = "Use YYYY-MM for the month";
    else releaseDate = `${month}-01`;
  }
  if (!TYPE_VALUES.includes(values.release_type)) errors.release_type = "Choose a release type";
  let season: number | null = null;
  if (values.release_type === "new_season") {
    if (!/^\d{1,2}$/.test(values.season_number?.trim() ?? "") || Number(values.season_number) < 1) errors.season_number = "Enter the season number (1 to 99)";
    else season = Number(values.season_number);
  }
  if (languages.length === 0) errors.languages = "Choose at least one language";
  const note = (values.note ?? "").trim();
  if (note.length > 200) errors.note = "Use at most 200 characters";

  const supabase = await createClient();
  const source = await pickedOrNewSource(supabase, formData);
  Object.assign(errors, source.errors);
  if (confirmed && !source.id && !Object.keys(source.errors).length) errors.source_id = "A confirmed release needs a source";
  if (confirmed && source.id) {
    const e = ottSourceError(true, source.type);
    if (e) errors.source_id = e;
  }
  const formBack = { ...values, languages: languages.join(","), confirmed: confirmed ? "on" : "", is_live: isLive ? "on" : "" };
  if (Object.keys(errors).length) return { status: "error", message: "Please fix the errors below.", fieldErrors: errors, values: formBack, at };

  const { data: platform } = await supabase.from("platforms").select("id").eq("id", values.platform_id).maybeSingle();
  if (!platform) return { status: "error", message: "Please fix the errors below.", fieldErrors: { platform_id: "That platform no longer exists" }, values: formBack, at };

  const row = {
    movie_id: values.movie_id,
    platform_id: values.platform_id,
    release_date: releaseDate,
    date_precision: precision,
    release_type: values.release_type,
    season_number: season,
    languages,
    confirmed,
    source_id: source.id,
    note: note || null,
    is_live: isLive,
  };

  if (!id) {
    const { data, error } = await supabase.from("ott_releases").insert(row).select("id").single();
    if (error) return { status: "error", message: userMessage(error), values: formBack, at };
    if (isLive) await refreshOtt(supabase, [row]);
    revalidateAdmin();
    redirect(`/admin/ott/${data.id}?saved=1`);
  }

  const { data: before } = await supabase.from("ott_releases").select("movie_id, release_date, date_precision, is_live").eq("id", id).maybeSingle();
  if (!before) return { status: "error", message: "This OTT release no longer exists.", at };
  const { error } = await supabase.from("ott_releases").update(row).eq("id", id);
  if (error) return { status: "error", message: userMessage(error), values: formBack, at };
  if (before.is_live || isLive) await refreshOtt(supabase, [before as OttRef, row]);
  revalidateAdmin(id);
  return { status: "success", message: isLive ? "Saved. It shows on the public site." : "Saved. It is not live yet.", at };
}

export async function setOttLive(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getStaff())) return { status: "error", message: "Your session ended. Sign in again." };
  const id = String(formData.get("id") ?? "");
  if (!z.uuid().safeParse(id).success) return { status: "error", message: "Unknown OTT release." };
  const live = formData.get("live") === "1";
  const supabase = await createClient();
  const { data, error } = await supabase.from("ott_releases").update({ is_live: live }).eq("id", id).select("movie_id, release_date, date_precision, is_live").maybeSingle();
  if (error) return { status: "error", message: userMessage(error) };
  if (!data) return { status: "error", message: "This OTT release no longer exists." };
  await logEvent(supabase, live ? "live_rows" : "unpublish_rows", "ott_releases", id, `${live ? "Published" : "Unpublished"} an OTT release`);
  await refreshOtt(supabase, [data as OttRef]);
  revalidateAdmin(id);
  return { status: "success", message: live ? "Published." : "Unpublished." };
}

export async function deleteOtt(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getAdminForAction())) return { status: "error", message: "Only admins can delete OTT releases. Unpublish it instead." };
  const id = String(formData.get("id") ?? "");
  if (!z.uuid().safeParse(id).success) return { status: "error", message: "Unknown OTT release." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("ott_releases").delete().eq("id", id).select("movie_id, release_date, date_precision, is_live").maybeSingle();
  if (error) return { status: "error", message: userMessage(error) };
  if (!data) return { status: "error", message: "This OTT release no longer exists." };
  if (data.is_live) await refreshOtt(supabase, [data as OttRef]);
  revalidateAdmin();
  const week = data.release_date && data.date_precision === "day" ? `week=${ottWeekStart(data.release_date)}&` : "";
  redirect(`/admin/ott?${week}deleted=1`);
}

// ---------------------------------------------------------------------------
// Paste rows
// ---------------------------------------------------------------------------

type PasteOtt = { movie_id: string; platform_id: string; release_date: string | null; date_precision: string; release_type: string; languages: string[]; confirmed: boolean };

export async function pasteOtt(_prev: PasteState, formData: FormData): Promise<PasteState> {
  if (!(await getStaff())) return { status: "error", message: "Your session ended. Sign in again." };
  const supabase = await createClient();
  const { data: platforms } = await supabase.from("platforms").select("id, slug");
  const platformBySlug = new Map((platforms ?? []).map((p) => [p.slug as string, p.id as string]));
  const movieCache = new Map<string, string | null>();

  return runPaste<PasteOtt>({
    supabase,
    formData,
    header: OTT_HEADER,
    duplicateText: "This release is already listed",
    check: async (r) => {
      const slug = r.movie_slug.trim().toLowerCase();
      if (!movieCache.has(slug)) {
        const { data } = await supabase.from("movies").select("id").eq("slug", slug).maybeSingle();
        movieCache.set(slug, (data?.id as string | undefined) ?? null);
      }
      const movieId = movieCache.get(slug);
      if (!movieId) return { error: "movie_slug: no movie with this slug. Add the movie first." };
      const platformId = platformBySlug.get(r.platform_slug.trim().toLowerCase());
      if (!platformId) return { error: `platform_slug: unknown. Use one of ${[...platformBySlug.keys()].join(", ")}` };
      const date = r.release_date.trim();
      if (date && !isDate(date)) return { error: "release_date: use YYYY-MM-DD, or leave it empty for to be announced" };
      const type = r.release_type.trim().toLowerCase().replace(/[\s-]+/g, "_");
      if (!TYPE_VALUES.includes(type)) return { error: `release_type: use ${TYPE_VALUES.join(", ")}` };
      if (type === "new_season") return { error: "release_type: new_season needs a season number. Add it with the form." };
      const languages = [...new Set(r.languages.toLowerCase().split(/[|;,/\s]+/).filter(Boolean))];
      const bad = languages.filter((l) => !(OTT_LANGUAGES as readonly string[]).includes(l));
      if (languages.length === 0 || bad.length) return { error: `languages: use ${OTT_LANGUAGES.join(", ")} separated by |` };
      const confirmed = truthy(r.confirmed);
      const rawUrl = r.source_url.trim();
      const url = rawUrl ? normalizeSourceUrl(rawUrl) : null;
      if (rawUrl && !url) return { error: "source_url: a full https:// address is needed" };
      if (confirmed && !url) return { error: "A confirmed release needs a source_url" };
      return {
        value: { movie_id: movieId, platform_id: platformId, release_date: date || null, date_precision: date ? "day" : "tba", release_type: type, languages, confirmed },
        source: url ? { url, publisher: r.source_publisher.trim().slice(0, 80) } : undefined,
      };
    },
    sourceFits: (v, type) => ottSourceError(v.confirmed, type),
    insert: async (v, sourceId) => supabase.from("ott_releases").insert({ ...v, source_id: sourceId, is_live: false }),
    afterAdd: async () => {
      revalidateAdmin();
    },
  });
}
