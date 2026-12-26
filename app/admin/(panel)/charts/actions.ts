"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAdminForAction, getStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { userMessage } from "@/lib/errors";
import { formValues, zodFieldErrors, type FormState } from "@/lib/form";
import type { PasteState } from "@/lib/admin/paste";
import { isMonday, sitePaths } from "@/lib/admin/release";
import { logEvent, pickedOrNewSource, runPaste } from "@/lib/admin/release-db";
import { queueRevalidate, uniqueSlug } from "@/lib/admin/editor";
import { CHART_HEADER, CHARTS, chartLabel, isChart } from "@/lib/admin/songs";

// PRD 8.13 chart week editor: positions are child rows with a Live switch.

type Supabase = Awaited<ReturnType<typeof createClient>>;

const NOT_STAFF = { status: "error" as const, message: "Your session ended. Sign in again." };
const DUPLICATE = "That position is already taken this week. Edit that row instead";
const SOURCE_ERROR = "A chart position needs a source of type Chart";

function week(formData: FormData): { chart: string; week: string } | null {
  const chart = String(formData.get("chart") ?? "");
  const start = String(formData.get("week_start") ?? "");
  return isChart(chart) && isMonday(start) ? { chart, week: start } : null;
}

const editorPath = (chart: string, start: string) => `/admin/charts/${chart}/${start}`;

async function refresh(supabase: Supabase, start: string) {
  await queueRevalidate(supabase, ["/songs/this-week", sitePaths.songsWeek(start), "/"]);
}

const position = (label: string) =>
  z
    .string()
    .trim()
    .refine((v) => /^\d{1,3}$/.test(v) && Number(v) >= 1 && Number(v) <= 100, `${label} must be 1 to 100`)
    .transform(Number);

const rowSchema = z.object({
  position: position("Position"),
  previous_position: z
    .string()
    .trim()
    .refine((v) => v === "" || (/^\d{1,3}$/.test(v) && Number(v) >= 1 && Number(v) <= 100), "Previous position must be 1 to 100, or empty for a new entry")
    .transform((v) => (v === "" ? null : Number(v))),
  song_id: z.uuid({ message: "Choose the song" }),
});

export async function saveChartEntry(_prev: FormState, formData: FormData): Promise<FormState> {
  const at = Date.now();
  if (!(await getStaff())) return { ...NOT_STAFF, at };
  const w = week(formData);
  if (!w) return { status: "error", message: "Unknown chart or week.", at };
  const id = String(formData.get("id") ?? "");
  if (id && !z.uuid().safeParse(id).success) return { status: "error", message: "Unknown row.", at };
  const values = formValues(formData, ["position", "previous_position", "song_id", "new_source_url", "new_source_publisher", "new_source_type"]);
  const parsed = rowSchema.safeParse(values);
  const errors: Record<string, string> = parsed.success ? {} : zodFieldErrors(parsed.error);
  const supabase = await createClient();
  const source = await pickedOrNewSource(supabase, formData);
  Object.assign(errors, source.errors);
  if (!source.id && !errors.source_id && !errors.new_source_url) errors.source_id = "Choose the chart's page as the source, or add it";
  if (source.type && source.type !== "chart") errors.source_id = SOURCE_ERROR;
  if (!parsed.success || Object.keys(errors).length) return { status: "error", message: "Please fix the errors below.", fieldErrors: errors, values, at };

  const row = { ...parsed.data, source_id: source.id };
  let wasLive = false;
  if (id) {
    const { data, error } = await supabase.from("chart_entries").update(row).eq("id", id).eq("chart", w.chart).eq("week_start", w.week).select("is_live").maybeSingle();
    if (error) return { status: "error", message: error.code === "23505" ? DUPLICATE : userMessage(error), values, at };
    if (!data) return { status: "error", message: "This row no longer exists.", values, at };
    wasLive = Boolean(data.is_live);
  } else {
    const { error } = await supabase.from("chart_entries").insert({ ...row, chart: w.chart, week_start: w.week, is_live: false });
    if (error) return { status: "error", message: error.code === "23505" ? DUPLICATE : userMessage(error), values, at };
  }
  if (wasLive) await refresh(supabase, w.week);
  revalidatePath(editorPath(w.chart, w.week));
  return { status: "success", message: id ? "Row saved." : "Row added as pending.", at };
}

export async function setChartEntryLive(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getStaff())) return NOT_STAFF;
  const w = week(formData);
  const id = String(formData.get("id") ?? "");
  if (!w || !z.uuid().safeParse(id).success) return { status: "error", message: "Unknown row." };
  const live = formData.get("live") === "1";
  const supabase = await createClient();
  const { data, error } = await supabase.from("chart_entries").update({ is_live: live }).eq("id", id).eq("chart", w.chart).eq("week_start", w.week).select("id").maybeSingle();
  if (error) return { status: "error", message: userMessage(error) };
  if (!data) return { status: "error", message: "This row no longer exists." };
  await logEvent(supabase, live ? "live_rows" : "unpublish_rows", "chart_entries", id, `${live ? "Published" : "Unpublished"} 1 position on ${chartLabel(w.chart)}, week of ${w.week}`);
  await refresh(supabase, w.week);
  revalidatePath(editorPath(w.chart, w.week));
  return { status: "success", message: live ? "Row published." : "Row unpublished." };
}

export async function publishPendingChart(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getStaff())) return NOT_STAFF;
  const w = week(formData);
  if (!w) return { status: "error", message: "Unknown chart or week." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("chart_entries").update({ is_live: true }).eq("chart", w.chart).eq("week_start", w.week).eq("is_live", false).select("id");
  if (error) return { status: "error", message: userMessage(error) };
  const n = (data ?? []).length;
  if (n === 0) return { status: "error", message: "There are no pending rows. Reload the page." };
  await logEvent(supabase, "live_rows", "chart_entries", null, `Published ${n} ${n === 1 ? "position" : "positions"} on ${chartLabel(w.chart)}, week of ${w.week}`);
  await refresh(supabase, w.week);
  revalidatePath(editorPath(w.chart, w.week));
  return { status: "success", message: `Published ${n} ${n === 1 ? "row" : "rows"}.` };
}

export async function deleteChartEntry(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getAdminForAction())) return { status: "error", message: "Only admins can delete chart rows. Unpublish it instead." };
  const w = week(formData);
  const id = String(formData.get("id") ?? "");
  if (!w || !z.uuid().safeParse(id).success) return { status: "error", message: "Unknown row." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("chart_entries").delete().eq("id", id).eq("chart", w.chart).eq("week_start", w.week).select("is_live").maybeSingle();
  if (error) return { status: "error", message: userMessage(error) };
  if (!data) return { status: "error", message: "This row no longer exists." };
  if (data.is_live) await refresh(supabase, w.week);
  revalidatePath(editorPath(w.chart, w.week));
  return { status: "success", message: "Row deleted." };
}

// ---------------------------------------------------------------------------
// Paste rows: position,song_title,movie_slug,previous_position,source_url
// ---------------------------------------------------------------------------

type PasteChart = {
  position: number;
  previous_position: number | null;
  song_id: string | null;
  /** A song to create on add, when no song matches the title (needs movie_slug). */
  new_song: { title: string; movie_id: string; language: string } | null;
};

export async function pasteChart(_prev: PasteState, formData: FormData): Promise<PasteState> {
  if (!(await getStaff())) return NOT_STAFF;
  const w = week(formData);
  if (!w) return { status: "error", message: "Unknown chart or week." };
  const supabase = await createClient();
  const publisher = CHARTS.find((c) => c.value === w.chart)!.publisher;
  const movies = new Map<string, { id: string; language: string } | null>();
  const seen = new Set<number>();

  return runPaste<PasteChart>({
    supabase,
    formData,
    header: CHART_HEADER,
    duplicateText: DUPLICATE,
    check: async (r) => {
      const pos = Number(r.position);
      if (!/^\d{1,3}$/.test(r.position.trim()) || pos < 1 || pos > 100) return { error: "position: use 1 to 100" };
      if (seen.has(pos)) return { error: `position: ${pos} appears twice in this paste` };
      seen.add(pos);
      const prev = r.previous_position.trim();
      if (prev && (!/^\d{1,3}$/.test(prev) || Number(prev) < 1 || Number(prev) > 100)) return { error: "previous_position: use 1 to 100, or leave empty" };
      const title = r.song_title.trim();
      if (!title || title.length > 150) return { error: "song_title: required, at most 150 characters" };
      const url = r.source_url.trim();
      if (!url.startsWith("https://")) return { error: "source_url: use the chart page's https:// address" };

      const slug = r.movie_slug.trim().toLowerCase();
      let movie: { id: string; language: string } | null = null;
      if (slug) {
        if (!movies.has(slug)) {
          const { data } = await supabase.from("movies").select("id, original_language").eq("slug", slug).maybeSingle();
          movies.set(slug, data ? { id: data.id as string, language: data.original_language as string } : null);
        }
        movie = movies.get(slug) ?? null;
        if (!movie) return { error: "movie_slug: no movie with this slug" };
      }

      let q = supabase.from("songs").select("id").ilike("title", title.replace(/[%_\\]/g, (c) => `\\${c}`));
      q = movie ? q.eq("movie_id", movie.id) : q;
      const { data: found } = await q.limit(2);
      if ((found ?? []).length > 1) return { error: "song_title: more than one song has this title. Add movie_slug, or add the row by hand" };
      const songId = (found ?? [])[0]?.id as string | undefined;
      if (!songId && !movie) return { error: "song_title: no song with this title. Add movie_slug to create it, or add the song first" };

      return {
        value: {
          position: pos,
          previous_position: prev ? Number(prev) : null,
          song_id: songId ?? null,
          new_song: songId ? null : { title, movie_id: movie!.id, language: movie!.language || "other" },
        },
        source: { url, publisher },
      };
    },
    sourceFits: (_v, type) => (type === "chart" ? null : SOURCE_ERROR),
    insert: async (v, sourceId) => {
      let songId = v.song_id;
      if (!songId && v.new_song) {
        const slug = (await uniqueSlug(supabase, "songs", v.new_song.title)) ?? undefined;
        if (!slug) return { error: { message: "Couldn't make a slug for the new song" } };
        const { data, error } = await supabase.from("songs").insert({ ...v.new_song, slug }).select("id").single();
        if (error) return { error };
        songId = data.id as string;
      }
      return supabase.from("chart_entries").insert({
        chart: w.chart,
        week_start: w.week,
        position: v.position,
        previous_position: v.previous_position,
        song_id: songId,
        source_id: sourceId,
        is_live: false,
      });
    },
    afterAdd: async () => {
      revalidatePath(editorPath(w.chart, w.week));
      revalidatePath("/admin/songs");
    },
  });
}
