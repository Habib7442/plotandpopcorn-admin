import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/admin/db";
import { liveUrl } from "@/lib/admin/editor";
import { MEDIA_COLUMNS, mediaItem } from "@/lib/admin/picker-items";
import { isoToIst, todayIST } from "@/lib/format";
import type { FormState } from "@/lib/form";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { EditorHeader } from "@/components/admin/editor/EditorHeader";
import { PostForm } from "../PostForm";
import { loadPostContext } from "../load";
import { deletePost } from "../actions";
import type { Revision } from "../History";

type Props = PageProps<"/admin/posts/[id]">;

async function load(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const supabase = await createClient();
  return must(
    await supabase
      .from("posts")
      .select(`*, cover:media!posts_cover_media_id_fkey(${MEDIA_COLUMNS}), og:media!posts_og_image_id_fkey(${MEDIA_COLUMNS})`)
      .eq("id", id)
      .maybeSingle(),
    "the post",
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const p = await load(id);
  return { title: p ? `Edit post: ${p.title}` : "Post not found" };
}

type LinkedMovie = { is_primary: boolean; movies: { id: string; title: string; year: number; slug: string; status: string } | null };
type LinkedPerson = { people: { id: string; name: string; slug: string; status: string } | null };
type PostSource = { id: string; claim: string; checked_on: string; sources: { id: string; url: string; publisher: string; source_type: string } | null };
type RevisionRow = { id: string; created_at: string; title: string; answer_line: string | null; body_md: string; status: string; profiles: { display_name: string | null } | null };

function summary(older: { title: string; answer_line: string | null; body_md: string }, newer: { title: string; answer_line: string | null; body_md: string }) {
  const parts = [older.title !== newer.title && "title", (older.answer_line ?? "") !== (newer.answer_line ?? "") && "answer line", older.body_md !== newer.body_md && "body"].filter(Boolean);
  return parts.length ? `changed ${parts.join(", ")}` : "no text change";
}

async function EditPostBody({ params, searchParams }: Props) {
  const me = await requireStaff();
  const { id } = await params;
  const sp = await searchParams;
  const p = await load(id);
  if (!p) notFound();

  const supabase = await createClient();
  const [ctx, movieRes, peopleRes, sourceRes, revRes, previewRes, url, moodRes] = await Promise.all([
    loadPostContext(),
    supabase.from("post_movies").select("is_primary, movies(id, title, year, slug, status)").eq("post_id", id).order("created_at"),
    supabase.from("post_people").select("people(id, name, slug, status)").eq("post_id", id).order("created_at"),
    supabase.from("post_sources").select("id, claim, checked_on, sources(id, url, publisher, source_type)").eq("post_id", id).order("position").order("created_at"),
    supabase.from("post_revisions").select("id, created_at, title, answer_line, body_md, status, profiles(display_name)").eq("post_id", id).order("created_at", { ascending: false }).limit(20),
    supabase.from("preview_tokens").select("id", { count: "exact", head: true }).eq("entity_type", "post").eq("entity_id", id).is("revoked_at", null).gt("expires_at", new Date().toISOString()),
    liveUrl(supabase, "posts", p.slug),
    supabase.from("post_moods").select("mood_id").eq("post_id", id),
  ]);
  const movies = ((must(movieRes, "linked movies") ?? []) as unknown as LinkedMovie[]).sort((a, b) => Number(b.is_primary) - Number(a.is_primary));
  const people = (must(peopleRes, "linked people") ?? []) as unknown as LinkedPerson[];
  const moodIds = ((must(moodRes, "mood tags") ?? []) as { mood_id: string }[]).map((r) => r.mood_id);
  const sources = (must(sourceRes, "sources") ?? []) as unknown as PostSource[];
  const revRows = (must(revRes, "the history") ?? []) as unknown as RevisionRow[];

  // Each revision is the text *before* a change; compare it with the next newer one.
  const revisions: Revision[] = revRows.map((r, i) => {
    const newer = i === 0 ? { title: p.title, answer_line: p.answer_line, body_md: p.body_md } : revRows[i - 1];
    return {
      id: r.id,
      created_at: r.created_at,
      actor: r.profiles?.display_name ?? null,
      status: r.status,
      title: r.title,
      answer_line: r.answer_line,
      body_md: r.body_md,
      summary: summary(r, newer),
    };
  });

  const initialState: FormState | undefined =
    sp.saved === "1"
      ? { status: "success", message: "Draft saved." }
      : sp.saved === "partial"
        ? { status: "error", message: "The post was created, but some rows (sources or linked items) weren't saved. Check them below and save again." }
        : undefined;
  const sched = isoToIst(p.publish_at);

  return (
    <div className="max-w-4xl space-y-6">
      <EditorHeader back={{ href: "/admin/posts", label: "Posts" }} title={`Edit post: ${p.title}`} status={p.status} liveUrl={url} updatedAt={p.updated_at} />

      <PostForm
        initialState={initialState}
        categories={ctx.categories}
        languages={ctx.languages.includes(p.language) ? ctx.languages : [...ctx.languages, p.language]}
        allowlist={ctx.allowlist}
        moods={ctx.moods}
        revisions={revisions}
        previewCount={previewRes.count ?? 0}
        today={todayIST()}
        initial={{
          id: p.id,
          status: p.status,
          ready_for_review: p.ready_for_review,
          publish_at: p.publish_at,
          title: p.title,
          slug: p.slug,
          category_id: p.category_id,
          answer_line: p.answer_line ?? "",
          excerpt: p.excerpt ?? "",
          language: p.language,
          featured: p.featured,
          author_name: p.author_name,
          body_md: p.body_md ?? "",
          top_embed_url: p.top_embed_url ?? "",
          movies: movies.flatMap((m) => (m.movies ? [{ id: m.movies.id, label: `${m.movies.title} (${m.movies.year})`, slug: m.movies.slug, detail: m.movies.status === "published" ? undefined : m.movies.status }] : [])),
          people: people.flatMap((r) => (r.people ? [{ id: r.people.id, label: r.people.name, slug: r.people.slug, detail: r.people.status === "published" ? undefined : r.people.status }] : [])),
          mood_ids: moodIds,
          verdict_md: p.verdict_md ?? "",
          where_to_watch_note: p.where_to_watch_note ?? "",
          cover: mediaItem(p.cover),
          sources: sources.map((s) => ({
            id: s.id,
            source_id: s.sources?.id,
            url: s.sources?.url ?? "",
            publisher: s.sources?.publisher ?? "",
            source_type: s.sources?.source_type ?? "",
            claim: s.claim,
            checked_on: s.checked_on,
          })),
          ai_assisted: p.ai_assisted,
          ai_note: p.ai_note ?? "",
          ig_caption: p.ig_caption ?? "",
          reel_outline: p.reel_outline ?? "",
          seo: {
            seo_title: p.seo_title ?? "",
            meta_description: p.meta_description ?? "",
            og_image: mediaItem(p.og),
            canonical_url: p.canonical_url ?? "",
            schema_type: p.schema_type,
            noindex: p.noindex,
          },
          publish_date: sched.date,
          publish_time: sched.time,
        }}
      />

      {me.role === "admin" && (
        <section aria-labelledby="danger-heading" className="space-y-3 rounded-xl border border-destructive/30 p-4 sm:p-6">
          <h2 id="danger-heading" className="text-base font-semibold text-destructive">
            12. Danger zone
          </h2>
          <ConfirmDialog
            triggerLabel="Delete post"
            triggerTestId="delete-post"
            title="Delete this post?"
            confirmLabel="Confirm delete"
            confirmTestId="confirm-delete"
            action={deletePost}
            hidden={{ id: p.id }}
            requireText={p.slug}
          >
            <p>{p.title}</p>
            <p>
              Its sources, links and history are deleted too. {p.status === "published" ? "The public URL will return 410 (gone). " : ""}This can&apos;t be undone; the audit log keeps a
              record.
            </p>
          </ConfirmDialog>
        </section>
      )}
    </div>
  );
}

export default function EditPostPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EditPostBody {...props} />
    </Suspense>
  );
}
