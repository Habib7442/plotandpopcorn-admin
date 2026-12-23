import { Suspense } from "react";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatIST } from "@/lib/format";
import { must } from "@/lib/admin/db";
import { PageHeader } from "@/components/admin/PageHeader";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { SourceForm } from "../SourceForm";
import { deleteSource } from "../actions";

type Props = PageProps<"/admin/sources/[id]">;

const USES_SHOWN = 100;

async function load(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const supabase = await createClient();
  return must(await supabase.from("source_library").select("*").eq("id", id).maybeSingle(), "the source");
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const s = await load(id);
  return { title: s ? `Edit source: ${s.publisher}` : "Source not found" };
}

async function EditSourcePageBody({ params, searchParams }: Props) {
  const me = await requireStaff();
  const { id } = await params;
  const sp = await searchParams;
  const s = await load(id);
  if (!s) notFound();

  const supabase = await createClient();
  const [postRes, movieRes] = await Promise.all([
    supabase.from("post_sources").select("claim, posts(id, title, status)", { count: "exact" }).eq("source_id", id).order("created_at", { ascending: false }).limit(USES_SHOWN),
    supabase.from("movie_sources").select("claim, movies(id, title, year)", { count: "exact" }).eq("source_id", id).order("created_at", { ascending: false }).limit(USES_SHOWN),
  ]);
  const posts = must(postRes, "where the source is used");
  const movies = must(movieRes, "where the source is used");
  const postTotal = postRes.count ?? 0;
  const movieTotal = movieRes.count ?? 0;
  type PostUse = { claim: string; posts: { id: string; title: string; status: string } | null };
  type MovieUse = { claim: string; movies: { id: string; title: string; year: number } | null };

  return (
    <div className="max-w-3xl space-y-8">
      <p className="text-sm">
        <Link href="/admin/sources" className="text-muted-foreground hover:text-foreground">
          ← Sources
        </Link>
      </p>
      <PageHeader
        title={`Edit source: ${s.publisher}`}
        description={<>Added {formatIST(s.created_at)} · last changed {formatIST(s.updated_at)}</>}
      />

      <SourceForm
        saved={sp.saved === "1"}
        initial={{
          id: s.id,
          url: s.url,
          publisher: s.publisher,
          page_title: s.page_title ?? "",
          source_type: s.source_type,
          notes: s.notes ?? "",
          archived_url: s.archived_url ?? "",
        }}
      />

      <section aria-labelledby="used-heading" className="space-y-3 border-t pt-6">
        <h2 id="used-heading" className="text-base font-semibold">
          Used by ({s.used_by})
        </h2>
        {s.used_by === 0 && <p className="text-sm text-muted-foreground">Not used by any post or movie yet.</p>}
        <ul className="space-y-1.5 text-sm">
          {((posts ?? []) as unknown as PostUse[]).map((u, i) =>
            u.posts ? (
              <li key={`p${i}`}>
                Post:{" "}
                <Link href={`/admin/posts/${u.posts.id}`} className="font-medium underline-offset-4 hover:underline">
                  {u.posts.title}
                </Link>{" "}
                <span className="text-muted-foreground">({u.posts.status}) — {u.claim}</span>
              </li>
            ) : null,
          )}
          {((movies ?? []) as unknown as MovieUse[]).map((u, i) =>
            u.movies ? (
              <li key={`m${i}`}>
                Movie:{" "}
                <Link href={`/admin/movies/${u.movies.id}`} className="font-medium underline-offset-4 hover:underline">
                  {u.movies.title} ({u.movies.year})
                </Link>{" "}
                <span className="text-muted-foreground">— {u.claim}</span>
              </li>
            ) : null,
          )}
        </ul>
        {(postTotal > USES_SHOWN || movieTotal > USES_SHOWN) && (
          <p role="status" className="text-sm text-muted-foreground">
            Showing the latest {USES_SHOWN} of each type ({postTotal} posts, {movieTotal} movies).
          </p>
        )}
      </section>

      {me.role === "admin" && (
        <section aria-labelledby="danger-heading" className="space-y-3 rounded-xl border border-destructive/30 p-5">
          <h2 id="danger-heading" className="text-base font-semibold text-destructive">
            Danger zone
          </h2>
          {s.used_by > 0 ? (
            <p className="text-sm text-muted-foreground">
              This source can&apos;t be deleted while {s.used_by} item(s) use it.
            </p>
          ) : (
            <ConfirmDialog
              triggerLabel="Delete"
              triggerTestId="delete-source"
              title="Delete this source?"
              confirmLabel="Confirm delete"
              confirmTestId="confirm-delete"
              action={deleteSource}
              hidden={{ id: s.id }}
            >
              <p>
                {s.publisher} — {s.url}
              </p>
              <p>This can&apos;t be undone. The audit log keeps a record.</p>
            </ConfirmDialog>
          )}
        </section>
      )}
    </div>
  );
}

// Static frame first; the session and database reads stream in inside
// <Suspense> (Next 16 instant navigations: no uncached data outside a boundary).
export default function EditSourcePage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EditSourcePageBody {...props} />
    </Suspense>
  );
}
