"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getAdminForAction, getStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { userMessage } from "@/lib/errors";
import { formValues, zodFieldErrors, type FormState } from "@/lib/form";
import { readTags } from "@/lib/admin/rows";
import { optionalSlug } from "@/lib/admin/slug";
import { LANGUAGES, values as valuesOf, youtubeId } from "@/lib/movies";
import { queueRevalidate, slugTaken, uniqueSlug } from "@/lib/admin/editor";
import { lyricsLike } from "@/lib/admin/songs";

const FIELDS = ["title", "slug", "movie_id", "album_title", "singers", "composer", "lyricist", "language", "youtube_url", "spotify_url", "about_md"];

const schema = z.object({
  title: z.string().trim().min(1, "Enter the song title").max(150, "Use at most 150 characters"),
  slug: optionalSlug,
  movie_id: z
    .string()
    .trim()
    .refine((v) => v === "" || z.uuid().safeParse(v).success, "Choose a movie from the list")
    .transform((v) => v || null),
  album_title: z.string().trim().max(150, "Use at most 150 characters").transform((v) => v || null),
  composer: z.string().trim().max(120, "Use at most 120 characters").transform((v) => v || null),
  lyricist: z.string().trim().max(120, "Use at most 120 characters").transform((v) => v || null),
  language: z.enum(valuesOf(LANGUAGES), { message: "Choose a language" }),
  youtube_url: z
    .string()
    .trim()
    .refine((v) => v === "" || youtubeId(v) !== null, "Use a YouTube link to the official video (https://www.youtube.com/watch?v=…)")
    .transform((v) => v || null),
  spotify_url: z
    .string()
    .trim()
    .refine((v) => v === "" || /^https:\/\/open\.spotify\.com\/track\/[A-Za-z0-9]+/.test(v), "Use a Spotify track link (https://open.spotify.com/track/…)")
    .transform((v) => (v ? v.split("?")[0] : null)),
  about_md: z.string().trim().max(500, "Use at most 500 characters").transform((v) => v || null),
});

/** Public pages that show songs: this week's songs and the movie page. */
async function songPaths(supabase: Awaited<ReturnType<typeof createClient>>, movieIds: (string | null)[]): Promise<string[]> {
  const ids = movieIds.filter((x): x is string => Boolean(x));
  const { data } = ids.length ? await supabase.from("movies").select("slug, status").in("id", ids) : { data: [] };
  return ["/songs/this-week", ...(data ?? []).filter((m) => m.status === "published").map((m) => `/movie/${m.slug}`)];
}

/** PRD 8.13 song editor. Songs are reference data: no draft or publish step. */
export async function saveSong(_prev: FormState, formData: FormData): Promise<FormState> {
  const at = Date.now();
  if (!(await getStaff())) return { status: "error", message: "Your session has ended. Sign in again.", at };
  const id = String(formData.get("id") ?? "");
  if (id && !z.uuid().safeParse(id).success) return { status: "error", message: "Unknown song.", at };
  const values = formValues(formData, FIELDS);
  const parsed = schema.safeParse(values);
  if (!parsed.success) return { status: "error", message: "Please fix the errors below.", fieldErrors: zodFieldErrors(parsed.error), values, at };
  const d = parsed.data;
  const supabase = await createClient();

  let before: { movie_id: string | null } | null = null;
  if (id) {
    const { data } = await supabase.from("songs").select("movie_id").eq("id", id).maybeSingle();
    if (!data) return { status: "error", message: "This song no longer exists.", at };
    before = data as { movie_id: string | null };
  }

  let slug = d.slug;
  if (slug) {
    if (await slugTaken(supabase, "songs", slug, id || undefined)) return { status: "error", message: "Please fix the errors below.", fieldErrors: { slug: "Another song already uses this slug" }, values, at };
  } else {
    const made = await uniqueSlug(supabase, "songs", d.title, id || undefined);
    if (!made) return { status: "error", message: "Couldn't make a slug from the title. Type one.", fieldErrors: { slug: "Type a slug" }, values, at };
    slug = made;
  }

  const row = {
    ...d,
    slug,
    singers: readTags(formData.get("singers"), 12, 80),
    youtube_video_id: d.youtube_url ? youtubeId(d.youtube_url) : null,
  };

  let songId = id;
  if (id) {
    const { error } = await supabase.from("songs").update(row).eq("id", id);
    if (error) return { status: "error", message: error.code === "23505" ? "Another song already uses this slug." : userMessage(error), values, at };
  } else {
    const { data, error } = await supabase.from("songs").insert(row).select("id").single();
    if (error) return { status: "error", message: error.code === "23505" ? "Another song already uses this slug." : userMessage(error), values, at };
    songId = data.id as string;
  }

  await queueRevalidate(supabase, await songPaths(supabase, [d.movie_id, before?.movie_id ?? null]));
  revalidatePath("/admin/songs");
  const warning = lyricsLike(d.about_md) ? "&lyrics=1" : "";
  redirect(`/admin/songs/${songId}?saved=1${warning}`);
}

/** Admin only. Chart positions of the song go with it. */
export async function deleteSong(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getAdminForAction())) return { status: "error", message: "Only admins can delete songs." };
  const id = String(formData.get("id") ?? "");
  if (!z.uuid().safeParse(id).success) return { status: "error", message: "Unknown song." };
  const supabase = await createClient();
  const { data: song } = await supabase.from("songs").select("slug, movie_id").eq("id", id).maybeSingle();
  if (!song) return { status: "error", message: "This song no longer exists." };
  if (String(formData.get("confirm_text") ?? "").trim() !== song.slug) return { status: "error", message: "Type the slug exactly to confirm." };
  const { count } = await supabase.from("chart_entries").select("id", { count: "exact", head: true }).eq("song_id", id).eq("is_live", true);
  if ((count ?? 0) > 0) return { status: "error", message: `This song has ${count} live chart position(s). Unpublish those first.` };
  const { error } = await supabase.from("songs").delete().eq("id", id);
  if (error) return { status: "error", message: userMessage(error) };
  await queueRevalidate(supabase, await songPaths(supabase, [song.movie_id as string | null]));
  revalidatePath("/admin/songs");
  redirect("/admin/songs?deleted=1");
}
