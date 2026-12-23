import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/admin/db";
import { liveUrl } from "@/lib/admin/editor";
import { linkValues, PERSON_LINKS } from "@/lib/admin/links";
import { MEDIA_COLUMNS, mediaItem } from "@/lib/admin/picker-items";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { EditorHeader } from "@/components/admin/editor/EditorHeader";
import { PersonForm } from "../PersonForm";
import { deletePerson } from "../actions";

type Props = PageProps<"/admin/people/[id]">;

const SHOWN = 100;

const ROLE_LABEL: Record<string, string> = {
  actor: "Actor",
  director: "Director",
  producer: "Producer",
  writer: "Writer",
  music_director: "Music director",
  cinematographer: "Cinematographer",
  editor: "Editor",
  other: "Other",
};

async function load(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const supabase = await createClient();
  return must(
    await supabase
      .from("people")
      .select(`*, image:media!people_image_media_id_fkey(${MEDIA_COLUMNS}), og:media!people_og_image_id_fkey(${MEDIA_COLUMNS})`)
      .eq("id", id)
      .maybeSingle(),
    "the person",
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const p = await load(id);
  return { title: p ? `Edit person: ${p.name}` : "Person not found" };
}

type CreditRow = { id: string; role: string; character_name: string | null; movies: { id: string; title: string; year: number; status: string } | null };
type PostRow = { posts: { id: string; title: string; status: string } | null };

async function EditPersonBody({ params, searchParams }: Props) {
  const me = await requireStaff();
  const { id } = await params;
  const sp = await searchParams;
  const p = await load(id);
  if (!p) notFound();

  const supabase = await createClient();
  const [creditRes, postRes, url] = await Promise.all([
    supabase
      .from("movie_credits")
      .select("id, role, character_name, movies(id, title, year, status)", { count: "exact" })
      .eq("person_id", id)
      .order("created_at", { ascending: false })
      .limit(SHOWN),
    supabase.from("post_people").select("posts(id, title, status)", { count: "exact" }).eq("person_id", id).order("created_at", { ascending: false }).limit(SHOWN),
    liveUrl(supabase, "people", p.slug),
  ]);
  const credits = (must(creditRes, "the filmography") ?? []) as unknown as CreditRow[];
  const posts = (must(postRes, "linked posts") ?? []) as unknown as PostRow[];
  const creditTotal = creditRes.count ?? 0;
  const postTotal = postRes.count ?? 0;
  credits.sort((a, b) => (b.movies?.year ?? 0) - (a.movies?.year ?? 0));

  return (
    <div className="max-w-4xl space-y-6">
      <EditorHeader back={{ href: "/admin/people", label: "People" }} title={`Edit person: ${p.name}`} status={p.status} liveUrl={url} updatedAt={p.updated_at} />

      <PersonForm
        saved={sp.saved === "1"}
        initial={{
          id: p.id,
          status: p.status,
          name: p.name,
          slug: p.slug,
          also_known_as: (p.also_known_as ?? []).join(", "),
          short_bio_md: p.short_bio_md ?? "",
          image: mediaItem(p.image),
          links: linkValues(p.official_links, PERSON_LINKS),
          seo: {
            seo_title: p.seo_title ?? "",
            meta_description: p.meta_description ?? "",
            og_image: mediaItem(p.og),
            canonical_url: p.canonical_url ?? "",
            schema_type: p.schema_type,
            noindex: p.noindex,
          },
        }}
      />

      <section aria-labelledby="filmography-heading" className="space-y-3 rounded-xl border bg-card p-4 sm:p-6">
        <h2 id="filmography-heading" className="text-base font-semibold">
          Filmography ({creditTotal})
        </h2>
        <p className="text-sm text-muted-foreground">Read-only. Add or change credits in each movie&apos;s Cast and crew section.</p>
        {credits.length === 0 ? (
          <p className="text-sm text-muted-foreground">No credits yet.</p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {credits.map((c) =>
              c.movies ? (
                <li key={c.id}>
                  <Link href={`/admin/movies/${c.movies.id}`} className="font-medium underline-offset-4 hover:underline">
                    {c.movies.title} ({c.movies.year})
                  </Link>{" "}
                  <span className="text-muted-foreground">
                    — {ROLE_LABEL[c.role] ?? c.role}
                    {c.character_name ? ` as ${c.character_name}` : ""}
                    {c.movies.status !== "published" ? ` · ${c.movies.status}` : ""}
                  </span>
                </li>
              ) : null,
            )}
          </ul>
        )}
        {creditTotal > SHOWN && <p className="text-sm text-muted-foreground">Showing the latest {SHOWN} of {creditTotal}.</p>}
      </section>

      <section aria-labelledby="posts-heading" className="space-y-3 rounded-xl border bg-card p-4 sm:p-6">
        <h2 id="posts-heading" className="text-base font-semibold">
          Linked posts ({postTotal})
        </h2>
        {posts.length === 0 ? (
          <p className="text-sm text-muted-foreground">No posts link this person yet.</p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {posts.map((r, i) =>
              r.posts ? (
                <li key={i}>
                  <Link href={`/admin/posts/${r.posts.id}`} className="font-medium underline-offset-4 hover:underline">
                    {r.posts.title}
                  </Link>{" "}
                  <span className="text-muted-foreground">({r.posts.status})</span>
                </li>
              ) : null,
            )}
          </ul>
        )}
        {postTotal > SHOWN && <p className="text-sm text-muted-foreground">Showing the latest {SHOWN} of {postTotal}.</p>}
      </section>

      {me.role === "admin" && (
        <section aria-labelledby="danger-heading" className="space-y-3 rounded-xl border border-destructive/30 p-4 sm:p-6">
          <h2 id="danger-heading" className="text-base font-semibold text-destructive">
            Danger zone
          </h2>
          {creditTotal + postTotal > 0 ? (
            <p className="text-sm text-muted-foreground">
              This person can&apos;t be deleted while they have credits or linked posts. Archive them instead.
            </p>
          ) : (
            <ConfirmDialog
              triggerLabel="Delete"
              triggerTestId="delete-person"
              title="Delete this person?"
              confirmLabel="Confirm delete"
              confirmTestId="confirm-delete"
              action={deletePerson}
              hidden={{ id: p.id }}
              requireText={p.slug}
            >
              <p>{p.name}</p>
              <p>This can&apos;t be undone. The audit log keeps a record.</p>
            </ConfirmDialog>
          )}
        </section>
      )}
    </div>
  );
}

export default function EditPersonPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EditPersonBody {...props} />
    </Suspense>
  );
}
