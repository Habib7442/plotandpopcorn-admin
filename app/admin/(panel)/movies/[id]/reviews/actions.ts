"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getAdminForAction, getStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { userMessage } from "@/lib/errors";
import { formValues, zodFieldErrors, type FormState } from "@/lib/form";
import { httpsUrl } from "@/lib/sources";
import { youtubeId } from "@/lib/movies";
import type { PasteState } from "@/lib/admin/paste";
import { REVIEW_HEADER, SENTIMENTS, isDate, sharedRun, valuesOf, wordCount } from "@/lib/admin/release";
import { loadMovieRef, logEvent, refreshRoundup, runPaste } from "@/lib/admin/release-db";

const FIELDS = ["outlet", "critic_name", "url", "published_on", "rating_value", "rating_scale", "sentiment", "verdict_line", "quote"];
const DUPLICATE = "This review is already on the list (same URL or video). Edit it instead";

const schema = z
  .object({
    outlet: z.string().trim().min(2, "Use at least 2 characters").max(80, "Use at most 80 characters"),
    critic_name: z.string().trim().max(80, "Use at most 80 characters").transform((v) => v || null),
    url: httpsUrl,
    published_on: z.string().trim().refine((v) => v === "" || isDate(v), "Use YYYY-MM-DD, or leave it empty").transform((v) => v || null),
    rating_value: z
      .string()
      .trim()
      .refine((v) => v === "" || /^\d{1,3}(\.\d{1,2})?$/.test(v), "Enter a number of at least 0 with at most 2 decimals")
      .transform((v) => (v === "" ? null : Number(v))),
    rating_scale: z.enum(["", "5", "10", "100"], { message: "Choose 5, 10, 100 or No score" }).transform((v) => (v === "" ? null : Number(v))),
    sentiment: z.enum(["", ...valuesOf(SENTIMENTS)], { message: "Choose a sentiment" }),
    verdict_line: z.string().trim().min(20, "Use at least 20 characters").max(200, "Use at most 200 characters"),
    quote: z
      .string()
      .trim()
      .max(300, "Use at most 300 characters")
      .refine((v) => wordCount(v) <= 25, "Use at most 25 words")
      .transform((v) => v || null),
  })
  .superRefine((v, ctx) => {
    if (v.rating_value !== null && v.rating_scale === null) ctx.addIssue({ code: "custom", path: ["rating_scale"], message: "Choose what the score is out of" });
    if (v.rating_value !== null && v.rating_scale !== null && v.rating_value > v.rating_scale) ctx.addIssue({ code: "custom", path: ["rating_value"], message: `The score can't be more than ${v.rating_scale}` });
    if (v.quote && v.quote.toLowerCase() === v.verdict_line.toLowerCase()) ctx.addIssue({ code: "custom", path: ["quote"], message: "The quote must differ from our summary" });
    // A YouTube link makes this a video review, where the sentiment may be left empty.
    if (!v.sentiment && !youtubeId(v.url)) ctx.addIssue({ code: "custom", path: ["sentiment"], message: "Choose a sentiment (only video reviews can leave it empty)" });
  })
  .transform((v) => ({ ...v, sentiment: v.sentiment || null, youtube_id: youtubeId(v.url) }));

function ids(formData: FormData) {
  const movieId = String(formData.get("movie_id") ?? "");
  const id = String(formData.get("id") ?? "");
  return {
    movieId: z.uuid().safeParse(movieId).success ? movieId : null,
    id: id && z.uuid().safeParse(id).success ? id : null,
    badId: Boolean(id) && !z.uuid().safeParse(id).success,
  };
}

const pagePath = (movieId: string) => `/admin/movies/${movieId}/reviews`;

function copyWarning(verdict: string, quote: string | null): string {
  return quote && sharedRun(verdict, quote) > 8 ? " Check it: our summary shares more than 8 words in a row with the quote. Put the summary in our own words." : "";
}

async function nextPosition(supabase: Awaited<ReturnType<typeof createClient>>, movieId: string): Promise<number> {
  const { data } = await supabase.from("reviews").select("position").eq("movie_id", movieId).order("position", { ascending: false }).limit(1).maybeSingle();
  return ((data?.position as number | undefined) ?? -1) + 1;
}

/** PRD 8.9 "Add a review line" (and Edit). New lines are pending. */
export async function saveReview(_prev: FormState, formData: FormData): Promise<FormState> {
  const at = Date.now();
  if (!(await getStaff())) return { status: "error", message: "Your session ended. Sign in again.", at };
  const { movieId, id, badId } = ids(formData);
  if (!movieId || badId) return { status: "error", message: "Unknown movie or review.", at };
  const values = formValues(formData, FIELDS);
  const parsed = schema.safeParse(values);
  if (!parsed.success) return { status: "error", message: "Please fix the errors below.", fieldErrors: zodFieldErrors(parsed.error), values, at };

  const supabase = await createClient();
  const movie = await loadMovieRef(supabase, movieId);
  if (!movie) return { status: "error", message: "This movie no longer exists.", at };
  const row = parsed.data;

  let wasLive = false;
  if (id) {
    const { data, error } = await supabase.from("reviews").update(row).eq("id", id).eq("movie_id", movieId).select("is_live").maybeSingle();
    if (error) return { status: "error", message: error.code === "23505" ? DUPLICATE : userMessage(error), values, at };
    if (!data) return { status: "error", message: "This review no longer exists.", values, at };
    wasLive = Boolean(data.is_live);
  } else {
    const { error } = await supabase.from("reviews").insert({ ...row, movie_id: movieId, position: await nextPosition(supabase, movieId), is_live: false });
    if (error) return { status: "error", message: error.code === "23505" ? DUPLICATE : userMessage(error), values, at };
  }
  if (wasLive) await refreshRoundup(supabase, movie.slug);
  const warning = copyWarning(row.verdict_line, row.quote);
  revalidatePath(pagePath(movieId));
  revalidatePath("/admin/reviews");
  if (id) redirect(`${pagePath(movieId)}?saved=1${warning ? "&copy=1" : ""}`);
  return { status: "success", message: `Review line added as pending.${warning}`, at };
}

export async function setReviewLive(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getStaff())) return { status: "error", message: "Your session ended. Sign in again." };
  const { movieId, id } = ids(formData);
  if (!movieId || !id) return { status: "error", message: "Unknown review." };
  const live = formData.get("live") === "1";
  const supabase = await createClient();
  const movie = await loadMovieRef(supabase, movieId);
  if (!movie) return { status: "error", message: "This movie no longer exists." };
  const { data, error } = await supabase.from("reviews").update({ is_live: live }).eq("id", id).eq("movie_id", movieId).select("id").maybeSingle();
  if (error) return { status: "error", message: userMessage(error) };
  if (!data) return { status: "error", message: "This review no longer exists." };
  await logEvent(supabase, live ? "live_rows" : "unpublish_rows", "movies", movieId, `${live ? "Published" : "Unpublished"} 1 review line for ${movie.title}`);
  await refreshRoundup(supabase, movie.slug);
  revalidatePath(pagePath(movieId));
  revalidatePath("/admin/reviews");
  return { status: "success", message: live ? "Review published." : "Review unpublished." };
}

export async function publishPendingReviews(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getStaff())) return { status: "error", message: "Your session ended. Sign in again." };
  const { movieId } = ids(formData);
  const rowIds = String(formData.get("ids") ?? "").split(",").filter((v) => z.uuid().safeParse(v).success);
  if (!movieId || rowIds.length === 0) return { status: "error", message: "There are no pending lines to publish." };
  const supabase = await createClient();
  const movie = await loadMovieRef(supabase, movieId);
  if (!movie) return { status: "error", message: "This movie no longer exists." };
  const { data, error } = await supabase.from("reviews").update({ is_live: true }).in("id", rowIds).eq("movie_id", movieId).eq("is_live", false).select("id");
  if (error) return { status: "error", message: userMessage(error) };
  const n = (data ?? []).length;
  if (n === 0) return { status: "error", message: "These lines were already published, or were removed. Reload the page." };
  await logEvent(supabase, "live_rows", "movies", movieId, `Published ${n} review ${n === 1 ? "line" : "lines"} for ${movie.title}`);
  await refreshRoundup(supabase, movie.slug);
  revalidatePath(pagePath(movieId));
  revalidatePath("/admin/reviews");
  const note = movie.roundup_status !== "published" ? " The roundup page itself is still a draft: publish it in the movie editor, section 9." : "";
  return { status: "success", message: `Published ${n} ${n === 1 ? "line" : "lines"}.${note}` };
}

/** Move a line up or down in the roundup. */
export async function moveReview(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getStaff())) return { status: "error", message: "Your session ended. Sign in again." };
  const { movieId, id } = ids(formData);
  if (!movieId || !id) return { status: "error", message: "Unknown review." };
  const up = formData.get("direction") === "up";
  const supabase = await createClient();
  const { data: list, error } = await supabase.from("reviews").select("id, position, is_live").eq("movie_id", movieId).order("position").order("created_at");
  if (error) return { status: "error", message: userMessage(error) };
  const order = (list ?? []).map((r) => r.id as string);
  const i = order.indexOf(id);
  const j = up ? i - 1 : i + 1;
  if (i === -1 || j < 0 || j >= order.length) return { status: "success" };
  [order[i], order[j]] = [order[j], order[i]];
  for (let k = 0; k < order.length; k++) {
    const { error: e } = await supabase.from("reviews").update({ position: k }).eq("id", order[k]).eq("movie_id", movieId);
    if (e) return { status: "error", message: userMessage(e) };
  }
  if ((list ?? []).some((r) => r.is_live)) {
    const movie = await loadMovieRef(supabase, movieId);
    if (movie) await refreshRoundup(supabase, movie.slug);
  }
  revalidatePath(pagePath(movieId));
  return { status: "success" };
}

export async function deleteReview(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getAdminForAction())) return { status: "error", message: "Only admins can delete review lines. Unpublish it instead." };
  const { movieId, id } = ids(formData);
  if (!movieId || !id) return { status: "error", message: "Unknown review." };
  const supabase = await createClient();
  const movie = await loadMovieRef(supabase, movieId);
  const { data, error } = await supabase.from("reviews").delete().eq("id", id).eq("movie_id", movieId).select("is_live").maybeSingle();
  if (error) return { status: "error", message: userMessage(error) };
  if (!data) return { status: "error", message: "This review no longer exists." };
  if (data.is_live && movie) await refreshRoundup(supabase, movie.slug);
  revalidatePath(pagePath(movieId));
  revalidatePath("/admin/reviews");
  return { status: "success", message: "Review line deleted." };
}

type PasteReview = z.infer<typeof schema>;

export async function pasteReviews(_prev: PasteState, formData: FormData): Promise<PasteState> {
  if (!(await getStaff())) return { status: "error", message: "Your session ended. Sign in again." };
  const { movieId } = ids(formData);
  if (!movieId) return { status: "error", message: "Unknown movie." };
  const supabase = await createClient();
  const movie = await loadMovieRef(supabase, movieId);
  if (!movie) return { status: "error", message: "This movie no longer exists." };
  let position = await nextPosition(supabase, movieId);

  return runPaste<PasteReview>({
    supabase,
    formData,
    header: REVIEW_HEADER,
    duplicateText: DUPLICATE,
    check: (r) => {
      const parsed = schema.safeParse({ ...r, sentiment: r.sentiment.trim().toLowerCase(), quote: "" });
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        return { error: `${issue.path.join(".") || "row"}: ${issue.message}` };
      }
      return { value: parsed.data };
    },
    insert: async (v) => supabase.from("reviews").insert({ ...v, movie_id: movieId, position: position++, is_live: false }),
    afterAdd: async () => {
      revalidatePath(pagePath(movieId));
      revalidatePath("/admin/reviews");
    },
  });
}
