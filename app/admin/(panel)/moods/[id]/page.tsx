import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/admin/db";
import { param } from "@/lib/admin/list";
import { liveUrl } from "@/lib/admin/editor";
import { MEDIA_COLUMNS, mediaItem } from "@/lib/admin/picker-items";
import * as t from "@/lib/admin/table";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { RowAction } from "@/components/admin/RowAction";
import { NoticeBanner } from "@/components/admin/StatusBanner";
import { EditorHeader } from "@/components/admin/editor/EditorHeader";
import { Section } from "@/components/admin/editor/EditorBits";
import { MoodForm } from "../MoodForm";
import { MoodItemForm, type MoodItemValues } from "../MoodItemForm";
import { deleteMood, deleteMoodItem, moveMoodItem, publishPendingMoodItems, setMoodItemLive } from "../actions";

type Props = PageProps<"/admin/moods/[id]">;

type Item = {
  id: string;
  blurb: string;
  is_sponsored: boolean;
  sponsor_name: string | null;
  is_live: boolean;
  movies: { id: string; title: string; year: number; slug: string; status: string } | null;
};

async function load(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const supabase = await createClient();
  return must(await supabase.from("moods").select(`*, og:media!moods_og_image_id_fkey(${MEDIA_COLUMNS})`).eq("id", id).maybeSingle(), "the mood");
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const m = await load(id);
  return { title: m ? `Edit mood: ${m.name}` : "Mood not found" };
}

async function EditMoodBody({ params, searchParams }: Props) {
  const me = await requireStaff();
  const { id } = await params;
  const sp = await searchParams;
  const m = await load(id);
  if (!m) notFound();

  const supabase = await createClient();
  const [itemsRes, url] = await Promise.all([
    supabase.from("mood_items").select("id, blurb, is_sponsored, sponsor_name, is_live, movies(id, title, year, slug, status)").eq("mood_id", id).order("position").order("created_at"),
    liveUrl(supabase, "moods", m.slug),
  ]);
  const items = (must(itemsRes, "picks") ?? []) as unknown as Item[];
  const movieIds = items.flatMap((i) => (i.movies ? [i.movies.id] : []));
  const watchable = new Set<string>();
  if (movieIds.length) {
    const { data } = await supabase.from("availability").select("movie_id").in("movie_id", movieIds).eq("is_live", true);
    for (const a of data ?? []) watchable.add(a.movie_id as string);
  }
  const pending = items.filter((i) => !i.is_live);
  const showing = items.filter((i) => i.is_live && i.movies?.status === "published").length;
  const editing = items.find((i) => i.id === param(sp, "edit"));
  const itemInitial: MoodItemValues = editing
    ? {
        id: editing.id,
        movie: editing.movies ? { id: editing.movies.id, label: `${editing.movies.title} (${editing.movies.year})`, slug: editing.movies.slug } : null,
        blurb: editing.blurb,
        is_sponsored: editing.is_sponsored,
        sponsor_name: editing.sponsor_name ?? "",
      }
    : { movie: null, blurb: "", is_sponsored: false, sponsor_name: "" };

  return (
    <div className="max-w-5xl space-y-6">
      <EditorHeader back={{ href: "/admin/moods", label: "Mood picks" }} title={`Edit mood: ${m.name}`} status={m.status} liveUrl={url} updatedAt={m.updated_at} />
      {param(sp, "item_saved") === "1" && <NoticeBanner tone="success">Pick saved.</NoticeBanner>}

      <MoodForm
        saved={sp.saved === "1"}
        initial={{
          id: m.id,
          status: m.status,
          name: m.name,
          slug: m.slug,
          tagline: m.tagline ?? "",
          sort_order: String(m.sort_order ?? 0),
          intro_md: m.intro_md ?? "",
          seo: {
            seo_title: m.seo_title ?? "",
            meta_description: m.meta_description ?? "",
            og_image: mediaItem(m.og),
            canonical_url: m.canonical_url ?? "",
            schema_type: m.schema_type,
            noindex: m.noindex,
          },
        }}
      />

      <Section
        id="picks"
        title="Picks"
        description={`${items.length} ${items.length === 1 ? "pick" : "picks"}, ${pending.length} pending, ${showing} showing on the public page (live with a published movie page). Shown in this order.`}
      >
        {pending.length > 0 && (
          <ConfirmDialog
            triggerLabel={`Publish ${pending.length} pending ${pending.length === 1 ? "pick" : "picks"}`}
            triggerTestId="publish-pending"
            title={`Publish ${pending.length} pending ${pending.length === 1 ? "pick" : "picks"}?`}
            confirmLabel="Publish picks"
            action={publishPendingMoodItems}
            hidden={{ mood_id: m.id, ids: pending.map((p) => p.id).join(",") }}
            danger={false}
          >
            <ul className="max-h-60 list-disc space-y-1 overflow-y-auto pl-5 text-foreground">
              {pending.map((p) => (
                <li key={p.id}>{p.movies ? `${p.movies.title} (${p.movies.year})` : "Removed movie"}</li>
              ))}
            </ul>
          </ConfirmDialog>
        )}
        <div className={t.tableWrap}>
          <table className={t.table}>
            <thead className={t.thead}>
              <tr>
                <th scope="col" className={t.th}>#</th>
                <th scope="col" className={t.th}>Movie</th>
                <th scope="col" className={t.th}>Why watch</th>
                <th scope="col" className={t.th}>Live</th>
                <th scope="col" className={t.th}>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {items.map((i, n) => {
                const name = i.movies ? `${i.movies.title} (${i.movies.year})` : "pick";
                return (
                  <tr key={i.id} className={`${t.tr} ${editing?.id === i.id ? "bg-muted/40" : ""}`}>
                    <td data-label="#" className={`${t.td} tabular-nums`}>{n + 1}</td>
                    <td className={`${t.tdTitle} font-medium`}>
                      {i.movies ? (
                        <Link href={`/admin/movies/${i.movies.id}`} className="underline-offset-4 hover:underline">{name}</Link>
                      ) : (
                        "—"
                      )}
                      {i.is_sponsored && <span className="ml-1.5 inline-flex rounded-full bg-warning-soft px-1.5 py-0.5 text-[11px] font-medium text-warning">Sponsored: {i.sponsor_name}</span>}
                      {i.movies && i.movies.status !== "published" && <span className="block text-xs font-normal text-warning">Hidden: the movie page is {i.movies.status}</span>}
                      {i.movies && !watchable.has(i.movies.id) && <span className="block text-xs font-normal text-warning">No live “Where to watch” rows yet</span>}
                    </td>
                    <td data-label="Why watch" className={`${t.td} min-w-56`}>{i.blurb}</td>
                    <td data-label="Live" className={t.td}>{i.is_live ? <span className="text-success">Live</span> : <span className="text-muted-foreground">Pending</span>}</td>
                    <td className={t.tdActions}>
                      <div className="flex flex-wrap items-start gap-2">
                        <Link href={`/admin/moods/${m.id}?edit=${i.id}#pick-form-heading`} className={`${t.rowLink} self-center`}>
                          Edit<span className="sr-only"> {name}</span>
                        </Link>
                        <RowAction action={setMoodItemLive} hidden={{ mood_id: m.id, id: i.id, live: i.is_live ? "0" : "1" }} label={i.is_live ? "Unpublish" : "Publish"} srLabel={name} />
                        {n > 0 && <RowAction action={moveMoodItem} hidden={{ mood_id: m.id, id: i.id, direction: "up" }} label="Up" srLabel={`Move ${name} up`} pendingText="Moving…" />}
                        {n < items.length - 1 && <RowAction action={moveMoodItem} hidden={{ mood_id: m.id, id: i.id, direction: "down" }} label="Down" srLabel={`Move ${name} down`} pendingText="Moving…" />}
                        <ConfirmDialog triggerLabel="Remove" title="Remove this pick?" confirmLabel="Remove pick" action={deleteMoodItem} hidden={{ mood_id: m.id, id: i.id }}>
                          <p>{name} will leave this mood. The movie page is not affected.</p>
                        </ConfirmDialog>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {items.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">No picks yet. Add the first one below.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Section>

      <section aria-labelledby="pick-form-heading" className="space-y-4 rounded-xl border bg-card p-4 sm:p-6">
        <h2 id="pick-form-heading" className="text-base font-semibold">
          {editing ? "Edit pick" : "Add a pick"}
        </h2>
        <MoodItemForm key={editing?.id ?? "new"} moodId={m.id} initial={itemInitial} />
      </section>

      {me.role === "admin" && (
        <section aria-labelledby="danger-heading" className="space-y-3 rounded-xl border border-destructive/30 p-4 sm:p-6">
          <h2 id="danger-heading" className="text-base font-semibold text-destructive">
            Danger zone
          </h2>
          <ConfirmDialog
            triggerLabel="Delete"
            triggerTestId="delete-mood"
            title="Delete this mood?"
            confirmLabel="Confirm delete"
            confirmTestId="confirm-delete"
            action={deleteMood}
            hidden={{ id: m.id }}
            requireText={m.slug}
          >
            <p>{m.name}, with all {items.length} picks.</p>
            <p>This can&apos;t be undone. To take it off the site, unpublish it instead.</p>
          </ConfirmDialog>
        </section>
      )}
    </div>
  );
}

export default function EditMoodPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EditMoodBody {...props} />
    </Suspense>
  );
}
