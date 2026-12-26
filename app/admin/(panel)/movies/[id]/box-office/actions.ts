"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getAdminForAction, getStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { userMessage } from "@/lib/errors";
import { formValues, zodFieldErrors, type FormState } from "@/lib/form";
import { normalizeSourceUrl } from "@/lib/sources";
import { truthy } from "@/lib/admin/csv";
import type { PasteState } from "@/lib/admin/paste";
import { BO_HEADER, BO_KINDS, BO_LANGUAGES, BO_METRICS, BO_REGIONS, BO_UNITS, addDays, dayNumber, isDate, valuesOf } from "@/lib/admin/release";
import { boSourceError, loadMovieRef, logEvent, pickedOrNewSource, refreshTracker, runPaste } from "@/lib/admin/release-db";

const FIELDS = ["date", "day_number", "region", "metric", "language_version", "amount", "unit", "kind", "is_cumulative", "note", "new_source_url", "new_source_publisher", "new_source_type"];
const DUPLICATE = "This figure already exists, edit it instead";

const amount = z
  .string()
  .trim()
  .refine((v) => /^\d{1,10}(\.\d{1,2})?$/.test(v), "Enter a number of at least 0 with at most 2 decimals")
  .transform(Number);

const schema = z.object({
  date: z.string().trim().refine(isDate, "Use YYYY-MM-DD"),
  day_number: z.string().trim().refine((v) => v === "" || /^\d{1,3}$/.test(v), "Use a whole number from 0 to 999"),
  region: z.enum(valuesOf(BO_REGIONS), { message: "Choose a region" }),
  metric: z.enum(valuesOf(BO_METRICS), { message: "Choose net or gross" }),
  language_version: z.enum(valuesOf(BO_LANGUAGES), { message: "Choose a language version" }),
  amount,
  unit: z.enum(valuesOf(BO_UNITS), { message: "Choose a unit" }),
  kind: z.enum(valuesOf(BO_KINDS), { message: "Choose a figure type" }),
  note: z.string().trim().max(200, "Use at most 200 characters").transform((v) => v || null),
});

function ids(formData: FormData) {
  const movieId = String(formData.get("movie_id") ?? "");
  const id = String(formData.get("id") ?? "");
  return {
    movieId: z.uuid().safeParse(movieId).success ? movieId : null,
    id: id && z.uuid().safeParse(id).success ? id : null,
    badId: Boolean(id) && !z.uuid().safeParse(id).success,
  };
}

const pagePath = (movieId: string) => `/admin/movies/${movieId}/box-office`;

/** PRD 8.8 "Add a figure" (and Edit). New rows are pending; an edited row keeps its Live state. */
export async function saveFigure(_prev: FormState, formData: FormData): Promise<FormState> {
  const at = Date.now();
  if (!(await getStaff())) return { status: "error", message: "Your session ended. Sign in again.", at };
  const { movieId, id, badId } = ids(formData);
  if (!movieId || badId) return { status: "error", message: "Unknown movie or figure.", at };
  const values = formValues(formData, FIELDS);
  values.is_cumulative = formData.get("is_cumulative") === "on" ? "on" : "";
  const parsed = schema.safeParse(values);
  const errors: Record<string, string> = parsed.success ? {} : zodFieldErrors(parsed.error);

  const supabase = await createClient();
  const movie = await loadMovieRef(supabase, movieId);
  if (!movie) return { status: "error", message: "This movie no longer exists.", at };

  let day: number | null = null;
  if (parsed.success) {
    const d = parsed.data;
    if (movie.release_date_india && d.date < addDays(movie.release_date_india, -1)) errors.date = "Use the release date or later (the day before is allowed for paid previews)";
    day = d.day_number !== "" ? Number(d.day_number) : dayNumber(movie.release_date_india, d.date);
    if (day === null && !errors.date) errors.day_number = "Enter the day number (the movie has no release date to count from)";
  }

  const source = await pickedOrNewSource(supabase, formData);
  Object.assign(errors, source.errors);
  if (!source.id && !Object.keys(source.errors).length) errors.source_id = "Choose a source, or add a new one";
  if (parsed.success && source.id) {
    const e = boSourceError(parsed.data.kind, source.type);
    if (e) errors.source_id = e;
  }
  if (!parsed.success || Object.keys(errors).length) return { status: "error", message: "Please fix the errors below.", fieldErrors: errors, values, at };

  const d = parsed.data;
  const row = {
    date: d.date,
    day_number: day!,
    region: d.region,
    metric: d.metric,
    language_version: d.language_version,
    amount: d.amount,
    unit: d.unit,
    kind: d.kind,
    is_cumulative: values.is_cumulative === "on",
    source_id: source.id!,
    note: d.note,
  };

  let wasLive = false;
  if (id) {
    const { data: updated, error } = await supabase.from("box_office_entries").update(row).eq("id", id).eq("movie_id", movieId).select("is_live").maybeSingle();
    if (error) return { status: "error", message: error.code === "23505" ? DUPLICATE : userMessage(error), values, at };
    if (!updated) return { status: "error", message: "This figure no longer exists.", values, at };
    wasLive = Boolean(updated.is_live);
  } else {
    const { error } = await supabase.from("box_office_entries").insert({ ...row, movie_id: movieId, is_live: false });
    if (error) return { status: "error", message: error.code === "23505" ? DUPLICATE : userMessage(error), values, at };
  }
  if (wasLive) await refreshTracker(supabase, movie.slug);

  // Soft warning: a running total lower than the previous one from the same source.
  let warning = "";
  if (row.is_cumulative) {
    const { data: prev } = await supabase
      .from("box_office_entries")
      .select("amount, date")
      .eq("movie_id", movieId)
      .eq("source_id", row.source_id)
      .eq("kind", row.kind)
      .eq("region", row.region)
      .eq("metric", row.metric)
      .eq("language_version", row.language_version)
      .eq("unit", row.unit)
      .eq("is_cumulative", true)
      .lt("date", row.date)
      .order("date", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (prev && Number(prev.amount) > row.amount) warning = ` Check it: this running total is lower than the one for ${prev.date} (${prev.amount}) from the same source.`;
  }

  revalidatePath(pagePath(movieId));
  revalidatePath("/admin/box-office");
  if (id) redirect(`${pagePath(movieId)}?saved=1${warning ? "&lower=1" : ""}`);
  return { status: "success", message: `Figure added as pending. Publish it when it is ready.${warning}`, at };
}

/** Live switch per row: editors can publish or unpublish one row. */
export async function setFigureLive(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getStaff())) return { status: "error", message: "Your session ended. Sign in again." };
  const { movieId, id } = ids(formData);
  if (!movieId || !id) return { status: "error", message: "Unknown figure." };
  const live = formData.get("live") === "1";
  const supabase = await createClient();
  const movie = await loadMovieRef(supabase, movieId);
  if (!movie) return { status: "error", message: "This movie no longer exists." };
  const { data, error } = await supabase.from("box_office_entries").update({ is_live: live }).eq("id", id).eq("movie_id", movieId).select("id").maybeSingle();
  if (error) return { status: "error", message: userMessage(error) };
  if (!data) return { status: "error", message: "This figure no longer exists." };
  await logEvent(supabase, live ? "live_rows" : "unpublish_rows", "movies", movieId, `${live ? "Published" : "Unpublished"} 1 box office row for ${movie.title}`);
  await refreshTracker(supabase, movie.slug);
  revalidatePath(pagePath(movieId));
  revalidatePath("/admin/box-office");
  return { status: "success", message: live ? "Figure published." : "Figure unpublished." };
}

/** PRD 8.8 "Publish N pending rows" (after the confirm modal). */
export async function publishPendingFigures(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getStaff())) return { status: "error", message: "Your session ended. Sign in again." };
  const { movieId } = ids(formData);
  const rowIds = String(formData.get("ids") ?? "").split(",").filter((v) => z.uuid().safeParse(v).success);
  if (!movieId || rowIds.length === 0) return { status: "error", message: "There are no pending rows to publish." };
  const supabase = await createClient();
  const movie = await loadMovieRef(supabase, movieId);
  if (!movie) return { status: "error", message: "This movie no longer exists." };
  const { data, error } = await supabase
    .from("box_office_entries")
    .update({ is_live: true })
    .in("id", rowIds)
    .eq("movie_id", movieId)
    .eq("is_live", false)
    .select("id");
  if (error) return { status: "error", message: userMessage(error) };
  const n = (data ?? []).length;
  if (n === 0) {
    // A retry after a publish that committed: still refresh the public pages.
    await refreshTracker(supabase, movie.slug);
    return { status: "error", message: "These rows were already published, or were removed. Reload the page." };
  }
  await logEvent(supabase, "live_rows", "movies", movieId, `Published ${n} box office ${n === 1 ? "row" : "rows"} for ${movie.title}`);
  await refreshTracker(supabase, movie.slug);
  revalidatePath(pagePath(movieId));
  revalidatePath("/admin/box-office");
  revalidatePath("/admin");
  const note = movie.tracker_status !== "published" ? " The tracker page itself is still a draft: publish it in the movie editor, section 9." : "";
  return { status: "success", message: `Published ${n} ${n === 1 ? "row" : "rows"}.${note}` };
}

export async function deleteFigure(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getAdminForAction())) return { status: "error", message: "Only admins can delete figures. Unpublish it instead." };
  const { movieId, id } = ids(formData);
  if (!movieId || !id) return { status: "error", message: "Unknown figure." };
  const supabase = await createClient();
  const movie = await loadMovieRef(supabase, movieId);
  const { data, error } = await supabase.from("box_office_entries").delete().eq("id", id).eq("movie_id", movieId).select("is_live").maybeSingle();
  if (error) return { status: "error", message: userMessage(error) };
  if (!data) {
    // A retry after a delete that committed: still refresh the public pages.
    if (movie) await refreshTracker(supabase, movie.slug);
    revalidatePath(pagePath(movieId));
    return { status: "error", message: "This figure no longer exists." };
  }
  if (data.is_live && movie) await refreshTracker(supabase, movie.slug);
  revalidatePath(pagePath(movieId));
  revalidatePath("/admin/box-office");
  return { status: "success", message: "Figure deleted." };
}

// ---------------------------------------------------------------------------
// Paste rows
// ---------------------------------------------------------------------------

type PasteFigure = {
  date: string;
  day_number: number;
  region: string;
  metric: string;
  language_version: string;
  amount: number;
  unit: string;
  kind: string;
  is_cumulative: boolean;
};

const norm = (v: string) => v.trim().toLowerCase().replace(/[’']/g, "").replace(/[\s-]+/g, "_");

export async function pasteFigures(_prev: PasteState, formData: FormData): Promise<PasteState> {
  if (!(await getStaff())) return { status: "error", message: "Your session ended. Sign in again." };
  const { movieId } = ids(formData);
  if (!movieId) return { status: "error", message: "Unknown movie." };
  const supabase = await createClient();
  const movie = await loadMovieRef(supabase, movieId);
  if (!movie) return { status: "error", message: "This movie no longer exists." };
  const release = movie.release_date_india;

  const pick = (list: readonly { value: string }[], raw: string, fallback?: string) => {
    const v = norm(raw) || fallback || "";
    return list.some((o) => o.value === v) ? v : null;
  };

  const state = await runPaste<PasteFigure>({
    supabase,
    formData,
    header: BO_HEADER,
    duplicateText: DUPLICATE,
    check: (r) => {
      if (!isDate(r.date)) return { error: "date: use YYYY-MM-DD" };
      if (!release) return { error: "The movie has no release date, so day numbers can't be filled in. Add figures one by one." };
      if (r.date < addDays(release, -1)) return { error: "date: before the release date (the day before is allowed for previews)" };
      const region = pick(BO_REGIONS, r.region);
      if (!region) return { error: "region: use india, overseas or worldwide" };
      const metric = pick(BO_METRICS, r.metric);
      if (!metric) return { error: "metric: use net or gross" };
      const language_version = pick(BO_LANGUAGES, r.language_version, "all");
      if (!language_version) return { error: "language_version: use all, hindi, telugu, tamil, malayalam, kannada or other" };
      if (!/^\d{1,10}(\.\d{1,2})?$/.test(r.amount)) return { error: "amount: a number with at most 2 decimals" };
      const unit = pick(BO_UNITS, r.unit.replace(/^crore$/i, "inr_crore"), "inr_crore");
      if (!unit) return { error: "unit: use inr_crore or usd_million" };
      const kind = pick(BO_KINDS, r.kind.replace(/^makers?\s*claim$/i, "makers_claim"));
      if (!kind) return { error: "kind: use estimate or makers_claim" };
      const url = normalizeSourceUrl(r.source_url);
      if (!url) return { error: "source_url: a full https:// address is needed" };
      return {
        value: { date: r.date, day_number: dayNumber(release, r.date)!, region, metric, language_version, amount: Number(r.amount), unit, kind, is_cumulative: truthy(r.is_cumulative) },
        source: { url, publisher: r.source_publisher.trim().slice(0, 80) },
      };
    },
    sourceFits: (v, type) => boSourceError(v.kind, type),
    insert: async (v, sourceId) => supabase.from("box_office_entries").insert({ ...v, movie_id: movieId, source_id: sourceId, is_live: false }),
    afterAdd: async () => {
      revalidatePath(pagePath(movieId));
      revalidatePath("/admin/box-office");
    },
  });
  return state;
}
