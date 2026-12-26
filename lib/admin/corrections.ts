import type { createClient } from "@/lib/supabase/server";
import { publicPath } from "@/lib/admin/editor";
import { sitePaths } from "@/lib/admin/release";

export type CorrectionEntity = "post" | "movie" | "tracker" | "roundup";

export const ENTITY_LABEL: Record<CorrectionEntity, string> = { post: "Post", movie: "Movie", tracker: "Box office", roundup: "Reviews" };

export type CorrectionTarget = { title: string; slug: string; adminHref: string; publicPath: string };

/** Admin link and public path of the item a correction belongs to. Trackers and roundups use the movie's slug. */
export function correctionTarget(type: CorrectionEntity, id: string, slug: string, title: string): CorrectionTarget {
  switch (type) {
    case "post":
      return { title, slug, adminHref: `/admin/posts/${id}`, publicPath: publicPath("posts", slug) };
    case "movie":
      return { title, slug, adminHref: `/admin/movies/${id}`, publicPath: publicPath("movies", slug) };
    case "tracker":
      return { title, slug, adminHref: `/admin/movies/${id}/box-office`, publicPath: sitePaths.tracker(slug) };
    case "roundup":
      return { title, slug, adminHref: `/admin/movies/${id}/reviews`, publicPath: sitePaths.roundup(slug) };
  }
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Looks up titles and slugs for a page of corrections: posts by id, everything else by movie id. */
export async function loadTargets(supabase: Supabase, rows: { entity_type: string; entity_id: string }[]): Promise<Map<string, CorrectionTarget>> {
  const postIds = [...new Set(rows.filter((r) => r.entity_type === "post").map((r) => r.entity_id))];
  const movieIds = [...new Set(rows.filter((r) => r.entity_type !== "post").map((r) => r.entity_id))];
  const [posts, movies] = await Promise.all([
    postIds.length ? supabase.from("posts").select("id, title, slug").in("id", postIds) : Promise.resolve({ data: [] }),
    movieIds.length ? supabase.from("movies").select("id, title, slug").in("id", movieIds) : Promise.resolve({ data: [] }),
  ]);
  const byId = new Map<string, { title: string; slug: string }>();
  for (const p of (posts.data ?? []) as { id: string; title: string; slug: string }[]) byId.set(`post|${p.id}`, p);
  for (const m of (movies.data ?? []) as { id: string; title: string; slug: string }[]) byId.set(`movie|${m.id}`, m);
  const out = new Map<string, CorrectionTarget>();
  for (const r of rows) {
    const hit = byId.get(`${r.entity_type === "post" ? "post" : "movie"}|${r.entity_id}`);
    if (hit) out.set(`${r.entity_type}|${r.entity_id}`, correctionTarget(r.entity_type as CorrectionEntity, r.entity_id, hit.slug, hit.title));
  }
  return out;
}
