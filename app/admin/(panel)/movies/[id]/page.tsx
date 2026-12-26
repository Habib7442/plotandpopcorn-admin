import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/admin/db";
import { liveUrl } from "@/lib/admin/editor";
import { linkValues, MOVIE_LINKS } from "@/lib/admin/links";
import { MEDIA_COLUMNS, mediaItem } from "@/lib/admin/picker-items";
import { todayIST } from "@/lib/format";
import type { FormState } from "@/lib/form";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { EditorHeader } from "@/components/admin/editor/EditorHeader";
import { Section } from "@/components/admin/editor/EditorBits";
import { MovieForm } from "../MovieForm";
import { deleteMovie } from "../actions";

type Props = PageProps<"/admin/movies/[id]">;

async function load(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const supabase = await createClient();
  return must(
    await supabase
      .from("movies")
      .select(
        `*, poster:media!movies_poster_media_id_fkey(${MEDIA_COLUMNS}), backdrop:media!movies_backdrop_media_id_fkey(${MEDIA_COLUMNS}), og:media!movies_og_image_id_fkey(${MEDIA_COLUMNS})`,
      )
      .eq("id", id)
      .maybeSingle(),
    "the movie",
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const m = await load(id);
  return { title: m ? `Edit movie: ${m.title} (${m.year})` : "Movie not found" };
}

type Credit = { id: string; role: string; character_name: string | null; billing_order: number; people: { id: string; name: string; slug: string; status: string } | null };
type Avail = {
  id: string;
  platform_id: string | null;
  type: string;
  region: string;
  title_url: string | null;
  verified_on: string;
  is_live: boolean;
  sources: { id: string; publisher: string; url: string } | null;
};
type MSource = { id: string; field: string; claim: string; checked_on: string; sources: { id: string; url: string; publisher: string; source_type: string } | null };
type LinkedPost = { is_primary: boolean; posts: { id: string; title: string; status: string } | null };

const POSTS_SHOWN = 50;

async function EditMovieBody({ params, searchParams }: Props) {
  const me = await requireStaff();
  const { id } = await params;
  const sp = await searchParams;
  const m = await load(id);
  if (!m) notFound();

  const supabase = await createClient();
  const [creditRes, availRes, srcRes, postRes, platformRes, url] = await Promise.all([
    supabase.from("movie_credits").select("id, role, character_name, billing_order, people(id, name, slug, status)").eq("movie_id", id).order("billing_order").order("created_at"),
    supabase.from("availability").select("id, platform_id, type, region, title_url, verified_on, is_live, sources(id, publisher, url)").eq("movie_id", id).order("created_at"),
    supabase.from("movie_sources").select("id, field, claim, checked_on, sources(id, url, publisher, source_type)").eq("movie_id", id).order("position"),
    supabase.from("post_movies").select("is_primary, posts(id, title, status)", { count: "exact" }).eq("movie_id", id).order("created_at", { ascending: false }).limit(POSTS_SHOWN),
    supabase.from("platforms").select("id, name, is_active").order("sort_order").order("name"),
    liveUrl(supabase, "movies", m.slug),
  ]);
  const credits = (must(creditRes, "cast and crew") ?? []) as unknown as Credit[];
  const avail = (must(availRes, "where to watch") ?? []) as unknown as Avail[];
  const msources = (must(srcRes, "sources") ?? []) as unknown as MSource[];
  const posts = (must(postRes, "linked posts") ?? []) as unknown as LinkedPost[];
  const postTotal = postRes.count ?? 0;
  const usedPlatforms = new Set(avail.map((a) => a.platform_id));
  const platforms = ((platformRes.data ?? []) as { id: string; name: string; is_active: boolean }[])
    .filter((p) => p.is_active || usedPlatforms.has(p.id))
    .map((p) => ({ id: p.id, name: p.is_active ? p.name : `${p.name} (inactive)` }));

  const initialState: FormState | undefined =
    sp.saved === "1"
      ? { status: "success", message: "Draft saved." }
      : sp.saved === "partial"
        ? { status: "error", message: "The movie was created, but some rows (cast, where to watch or sources) weren't saved. Check them below and save again." }
        : undefined;

  return (
    <div className="max-w-4xl space-y-6">
      <EditorHeader back={{ href: "/admin/movies", label: "Movies & series" }} title={`Edit movie: ${m.title} (${m.year})`} status={m.status} liveUrl={url} updatedAt={m.updated_at} />

      <MovieForm
        initialState={initialState}
        platforms={platforms}
        today={todayIST()}
        isAdmin={me.role === "admin"}
        initial={{
          id: m.id,
          status: m.status,
          title: m.title,
          original_title: m.original_title ?? "",
          slug: m.slug,
          kind: m.kind,
          year: String(m.year),
          industry: m.industry,
          original_language: m.original_language,
          languages: m.languages ?? [],
          genres: m.genres ?? [],
          synopsis_md: m.synopsis_md ?? "",
          release_date_india: m.release_date_india ?? "",
          release_date_precision: m.release_date_precision,
          release_status: m.release_status,
          runtime_minutes: m.runtime_minutes ? String(m.runtime_minutes) : "",
          certificate: m.certificate ?? "",
          season_count: m.season_count ? String(m.season_count) : "",
          production_houses: (m.production_houses ?? []).join(", "),
          poster: mediaItem(m.poster),
          backdrop: mediaItem(m.backdrop),
          trailer_url: m.trailer_url ?? "",
          verdict_md: m.verdict_md ?? "",
          links: linkValues(m.official_links, MOVIE_LINKS),
          tracker_status: m.tracker_status,
          tracker_intro_md: m.tracker_intro_md ?? "",
          roundup_status: m.roundup_status,
          roundup_intro_md: m.roundup_intro_md ?? "",
          tracker_seo_title: m.tracker_seo_title ?? "",
          tracker_meta_description: m.tracker_meta_description ?? "",
          roundup_seo_title: m.roundup_seo_title ?? "",
          roundup_meta_description: m.roundup_meta_description ?? "",
          imdb_id: m.imdb_id ?? "",
          tmdb_id: m.tmdb_id ? String(m.tmdb_id) : "",
          seo: {
            seo_title: m.seo_title ?? "",
            meta_description: m.meta_description ?? "",
            og_image: mediaItem(m.og),
            canonical_url: m.canonical_url ?? "",
            schema_type: m.schema_type === "TVSeries" ? "TVSeries" : "Movie",
            noindex: m.noindex,
          },
          credits: credits.map((c) => ({
            id: c.id,
            person: c.people ? { id: c.people.id, label: c.people.name, slug: c.people.slug, detail: c.people.status === "published" ? undefined : c.people.status } : null,
            role: c.role,
            character_name: c.character_name ?? "",
            billing_order: String(c.billing_order),
          })),
          availability: avail.map((a) => ({
            id: a.id,
            platform_id: a.platform_id ?? "",
            type: a.type,
            region: a.region,
            title_url: a.title_url ?? "",
            verified_on: a.verified_on,
            source: a.sources ? { id: a.sources.id, label: a.sources.publisher, detail: a.sources.url } : null,
            is_live: a.is_live,
          })),
          sources: msources.map((s) => ({
            id: s.id,
            source_id: s.sources?.id,
            url: s.sources?.url ?? "",
            publisher: s.sources?.publisher ?? "",
            source_type: s.sources?.source_type ?? "",
            claim: s.claim,
            checked_on: s.checked_on,
            field: s.field,
          })),
        }}
        linkedPosts={
          <Section id="linked-posts" title={`11. Linked posts (${postTotal})`} description="Read-only. Link movies from the post editor.">
            {posts.length === 0 ? (
              <p className="text-sm text-muted-foreground">No posts link this movie yet.</p>
            ) : (
              <ul className="space-y-1.5 text-sm">
                {posts.map((p, i) =>
                  p.posts ? (
                    <li key={i}>
                      <Link href={`/admin/posts/${p.posts.id}`} className="font-medium underline-offset-4 hover:underline">
                        {p.posts.title}
                      </Link>{" "}
                      <span className="text-muted-foreground">
                        ({p.posts.status}
                        {p.is_primary ? ", primary movie" : ""})
                      </span>
                    </li>
                  ) : null,
                )}
              </ul>
            )}
            {postTotal > POSTS_SHOWN && <p className="text-sm text-muted-foreground">Showing the latest {POSTS_SHOWN} of {postTotal}.</p>}
          </Section>
        }
      />

      {me.role === "admin" && (
        <section aria-labelledby="danger-heading" className="space-y-3 rounded-xl border border-destructive/30 p-4 sm:p-6">
          <h2 id="danger-heading" className="text-base font-semibold text-destructive">
            Danger zone
          </h2>
          {postTotal > 0 ? (
            <p className="text-sm text-muted-foreground">This movie can&apos;t be deleted while posts link it. Archive it instead.</p>
          ) : (
            <ConfirmDialog
              triggerLabel="Delete"
              triggerTestId="delete-movie"
              title="Delete this movie?"
              confirmLabel="Confirm delete"
              confirmTestId="confirm-delete"
              action={deleteMovie}
              hidden={{ id: m.id }}
              requireText={m.slug}
            >
              <p>
                {m.title} ({m.year})
              </p>
              <p>Its cast, where-to-watch rows and source links are deleted too. This can&apos;t be undone.</p>
            </ConfirmDialog>
          )}
        </section>
      )}
    </div>
  );
}

export default function EditMoviePage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EditMovieBody {...props} />
    </Suspense>
  );
}
