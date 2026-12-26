import "server-only";
import { createClient } from "@/lib/supabase/server";

/** What both post editor pages need: categories, moods and site settings. */
export async function loadPostContext() {
  const supabase = await createClient();
  const [{ data: categories }, { data: settings }, { data: moods }] = await Promise.all([
    supabase.from("categories").select("id, name, min_words, requires_movie").order("sort_order").order("name"),
    supabase.from("site_settings").select("default_author_name, default_ai_note, enabled_languages, embed_allowlist").maybeSingle(),
    supabase.from("moods").select("id, name, status").order("sort_order").order("name"),
  ]);
  return {
    categories: (categories ?? []) as { id: string; name: string; min_words: number; requires_movie: boolean }[],
    authorName: (settings?.default_author_name as string | undefined) ?? "PlotandPopcorn Desk",
    aiNote: (settings?.default_ai_note as string | undefined) ?? "",
    languages: (settings?.enabled_languages as string[] | undefined) ?? ["en"],
    allowlist: (settings?.embed_allowlist as string[] | undefined) ?? [],
    moods: (moods ?? []) as { id: string; name: string; status: string }[],
  };
}
