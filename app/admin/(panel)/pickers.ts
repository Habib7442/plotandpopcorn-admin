"use server";

import { z } from "zod";
import { getStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { likeTerm } from "@/lib/admin/list";
import { slugify, SLUG_RE } from "@/lib/admin/slug";
import { uniqueSlug } from "@/lib/admin/editor";
import { userMessage } from "@/lib/errors";

// Search actions behind the movie, person, media and source pickers (rule A4).
// They run with the signed-in user's client, so RLS applies.

export type PickerItem = {
  id: string;
  label: string;
  slug?: string;
  detail?: string;
  /** extra values a picker fills in (e.g. a source's url and type) */
  meta?: Record<string, string>;
  /** media only */
  image?: { src: string; width: number; height: number; alt: string };
};

const LIMIT = 8;

function clean(q: unknown): string {
  return typeof q === "string" ? q.trim().slice(0, 100) : "";
}

/** Exact slug matches first, then the rest. */
function exactFirst(items: PickerItem[], q: string): PickerItem[] {
  const s = q.toLowerCase();
  return [...items.filter((i) => i.slug === s), ...items.filter((i) => i.slug !== s)];
}

/**
 * Part of a slug ("harry-potter") matches the slug and, with spaces for
 * hyphens, the name or title ("Harry Potter and the…").
 */
function slugFilter(query: string, nameColumn: string): string {
  const q = query.toLowerCase();
  if (!SLUG_RE.test(q)) return "";
  let f = `,slug.ilike."%${likeTerm(q)}%"`;
  if (q.includes("-")) f += `,${nameColumn}.ilike."%${likeTerm(q.replace(/-/g, " "))}%"`;
  return f;
}

export async function searchPeople(q: string): Promise<PickerItem[]> {
  if (!(await getStaff())) return [];
  const query = clean(q);
  if (!query) return [];
  const term = likeTerm(query);
  const supabase = await createClient();
  let filter = `name.ilike."%${term}%"`;
  filter += slugFilter(query, "name");
  const { data } = await supabase.from("people").select("id, name, slug, status").or(filter).order("name").limit(LIMIT);
  return exactFirst(
    (data ?? []).map((p) => ({ id: p.id, label: p.name, slug: p.slug, detail: p.status === "published" ? undefined : p.status })),
    query,
  );
}

export async function searchMovies(q: string): Promise<PickerItem[]> {
  if (!(await getStaff())) return [];
  const query = clean(q);
  if (!query) return [];
  const term = likeTerm(query);
  const supabase = await createClient();
  let filter = `title.ilike."%${term}%",original_title.ilike."%${term}%"`;
  filter += slugFilter(query, "title");
  const { data } = await supabase
    .from("movies")
    .select("id, title, year, slug, kind, status")
    .or(filter)
    .order("year", { ascending: false })
    .limit(LIMIT);
  return exactFirst(
    (data ?? []).map((m) => ({
      id: m.id,
      label: `${m.title} (${m.year})`,
      slug: m.slug,
      detail: [m.kind !== "film" ? m.kind : null, m.status !== "published" ? m.status : null].filter(Boolean).join(" · ") || undefined,
    })),
    query,
  );
}

/** PRD 8.14: homepage slots point only at published posts. */
export async function searchPublishedPosts(q: string): Promise<PickerItem[]> {
  if (!(await getStaff())) return [];
  const query = clean(q);
  const supabase = await createClient();
  let req = supabase.from("posts").select("id, title, slug, published_at").eq("status", "published");
  if (query) {
    const term = likeTerm(query);
    req = req.or(`title.ilike."%${term}%",slug.ilike."%${term}%"`);
  }
  const { data } = await req.order("published_at", { ascending: false }).limit(LIMIT);
  return (data ?? []).map((p) => ({ id: p.id, label: p.title, slug: p.slug, detail: p.published_at ? String(p.published_at).slice(0, 10) : undefined }));
}

/** PRD 8.13: songs for chart rows and edition picks. */
export async function searchSongs(q: string): Promise<PickerItem[]> {
  if (!(await getStaff())) return [];
  const query = clean(q);
  if (!query) return [];
  const term = likeTerm(query);
  const supabase = await createClient();
  const { data } = await supabase
    .from("songs")
    .select("id, title, slug, singers, movies(title, year)")
    .or(`title.ilike."%${term}%",slug.ilike."%${term}%"`)
    .order("updated_at", { ascending: false })
    .limit(LIMIT);
  return exactFirst(
    (data ?? []).map((s) => {
      const movie = s.movies as unknown as { title: string; year: number } | null;
      return { id: s.id, label: s.title, slug: s.slug, detail: [movie ? `${movie.title} (${movie.year})` : null, (s.singers as string[]).slice(0, 2).join(", ")].filter(Boolean).join(" · ") || undefined };
    }),
    query,
  );
}

export async function searchMedia(q: string): Promise<PickerItem[]> {
  if (!(await getStaff())) return [];
  const query = clean(q);
  const supabase = await createClient();
  let req = supabase.from("media").select("id, alt_text, file_name, sanity_url, width, height, origin");
  if (query) {
    const term = likeTerm(query);
    req = req.or(`alt_text.ilike."%${term}%",file_name.ilike."%${term}%",caption.ilike."%${term}%",credit.ilike."%${term}%"`);
  }
  const { data } = await req.order("created_at", { ascending: false }).limit(12);
  return (data ?? []).map((m) => ({
    id: m.id,
    label: m.alt_text,
    detail: `${m.width}×${m.height} · ${m.file_name}`,
    image: { src: m.sanity_url, width: m.width, height: m.height, alt: m.alt_text },
  }));
}

export async function searchSources(q: string): Promise<PickerItem[]> {
  if (!(await getStaff())) return [];
  const query = clean(q);
  if (!query) return [];
  const term = likeTerm(query);
  const supabase = await createClient();
  const { data } = await supabase
    .from("sources")
    .select("id, url, publisher, page_title, source_type")
    .or(`publisher.ilike."%${term}%",url.ilike."%${term}%",page_title.ilike."%${term}%"`)
    .order("updated_at", { ascending: false })
    .limit(LIMIT);
  return (data ?? []).map((s) => ({
    id: s.id,
    label: s.publisher,
    detail: s.page_title ? `${s.page_title} · ${s.url}` : s.url,
    meta: { url: s.url, source_type: s.source_type },
  }));
}

/** PRD 8.5: possible duplicates while creating a movie (trigram match). */
export async function similarMovies(title: string): Promise<PickerItem[]> {
  if (!(await getStaff())) return [];
  const query = clean(title);
  if (query.length < 3) return [];
  const supabase = await createClient();
  const { data } = await supabase.rpc("similar_movies", { p_title: query, p_limit: 5 });
  return ((data ?? []) as { id: string; title: string; year: number; slug: string }[]).map((m) => ({
    id: m.id,
    label: `${m.title} (${m.year})`,
    slug: m.slug,
  }));
}

/** PRD 8.5 "Create new person": a draft person with a name and slug. */
export async function createPersonQuick(
  name: string,
  slug: string,
): Promise<{ ok: true; item: PickerItem } | { ok: false; message: string; field?: "name" | "slug" }> {
  if (!(await getStaff())) return { ok: false, message: "Your session has ended. Sign in again." };
  const cleanName = z.string().trim().min(1).max(120).safeParse(name);
  if (!cleanName.success) return { ok: false, message: "Enter a name (up to 120 characters).", field: "name" };
  const supabase = await createClient();

  let finalSlug = slug.trim().toLowerCase();
  if (finalSlug) {
    if (finalSlug.length < 3 || finalSlug.length > 80 || !SLUG_RE.test(finalSlug)) {
      return { ok: false, message: "Use 3 to 80 lowercase letters, digits and hyphens for the slug.", field: "slug" };
    }
    const { data: taken } = await supabase.from("people").select("id, name").eq("slug", finalSlug).maybeSingle();
    if (taken) return { ok: false, message: `That slug is already used by ${taken.name}. Search for them instead.`, field: "slug" };
  } else {
    const made = await uniqueSlug(supabase, "people", slugify(cleanName.data));
    if (!made) return { ok: false, message: "Couldn't make a slug. Type one.", field: "slug" };
    finalSlug = made;
  }

  const { data, error } = await supabase.from("people").insert({ name: cleanName.data, slug: finalSlug }).select("id, name, slug").single();
  if (error) {
    if (error.code === "23505") return { ok: false, message: "That slug was just taken. Try another.", field: "slug" };
    return { ok: false, message: userMessage(error) };
  }
  return { ok: true, item: { id: data.id, label: data.name, slug: data.slug, detail: "draft" } };
}

/** Markdown preview: titles for [[movie:slug]], [[person:slug]], [[post:slug]] (PRD 5.2). */
export async function resolveRefs(refs: string[]): Promise<Record<string, { title: string; path: string; status: string } | null>> {
  if (!(await getStaff())) return {};
  const wanted = { movie: new Set<string>(), person: new Set<string>(), post: new Set<string>() };
  for (const ref of refs.slice(0, 100)) {
    const m = /^(movie|person|post):([a-z0-9-]{1,80})$/.exec(ref);
    if (m) wanted[m[1] as keyof typeof wanted].add(m[2]);
  }
  const supabase = await createClient();
  const out: Record<string, { title: string; path: string; status: string } | null> = {};
  for (const ref of refs) out[ref] = null;
  const [movies, people, posts] = await Promise.all([
    wanted.movie.size ? supabase.from("movies").select("slug, title, year, status").in("slug", [...wanted.movie]) : null,
    wanted.person.size ? supabase.from("people").select("slug, name, status").in("slug", [...wanted.person]) : null,
    wanted.post.size ? supabase.from("posts").select("slug, title, status").in("slug", [...wanted.post]) : null,
  ]);
  for (const m of movies?.data ?? []) out[`movie:${m.slug}`] = { title: `${m.title} (${m.year})`, path: `/movie/${m.slug}`, status: m.status };
  for (const p of people?.data ?? []) out[`person:${p.slug}`] = { title: p.name, path: `/people/${p.slug}`, status: p.status };
  for (const p of posts?.data ?? []) out[`post:${p.slug}`] = { title: p.title, path: `/news/${p.slug}`, status: p.status };
  return out;
}
