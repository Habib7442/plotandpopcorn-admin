import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/admin/db";
import { param } from "@/lib/admin/list";
import { chartLabel } from "@/lib/admin/songs";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { NoticeBanner } from "@/components/admin/StatusBanner";
import { EditorHeader } from "@/components/admin/editor/EditorHeader";
import { SongForm } from "../SongForm";
import { deleteSong } from "../actions";

type Props = PageProps<"/admin/songs/[id]">;

async function load(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const supabase = await createClient();
  return must(await supabase.from("songs").select("*, movies(id, title, year, slug)").eq("id", id).maybeSingle(), "the song");
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const s = await load(id);
  return { title: s ? `Edit song: ${s.title}` : "Song not found" };
}

type Entry = { id: string; chart: string; week_start: string; position: number; is_live: boolean };

async function EditSongBody({ params, searchParams }: Props) {
  const me = await requireStaff();
  const { id } = await params;
  const sp = await searchParams;
  const s = await load(id);
  if (!s) notFound();
  const supabase = await createClient();
  const { data } = await supabase.from("chart_entries").select("id, chart, week_start, position, is_live").eq("song_id", id).order("week_start", { ascending: false }).limit(30);
  const entries = (data ?? []) as Entry[];
  const movie = s.movies as { id: string; title: string; year: number; slug: string } | null;

  return (
    <div className="max-w-3xl space-y-6">
      <EditorHeader back={{ href: "/admin/songs", label: "Songs & charts" }} title={`Edit song: ${s.title}`} updatedAt={s.updated_at} />
      {param(sp, "saved") === "1" && <NoticeBanner tone="success">Song saved.</NoticeBanner>}
      {param(sp, "lyrics") === "1" && (
        <NoticeBanner tone="info">Check it: “About the song” has four or more short lines in a row, which looks like lyrics. Never paste lyrics; describe the song in our own words.</NoticeBanner>
      )}
      <SongForm
        initial={{
          id: s.id,
          title: s.title,
          slug: s.slug,
          movie: movie ? { id: movie.id, label: `${movie.title} (${movie.year})`, slug: movie.slug } : null,
          album_title: s.album_title ?? "",
          singers: (s.singers ?? []).join(", "),
          composer: s.composer ?? "",
          lyricist: s.lyricist ?? "",
          language: s.language,
          youtube_url: s.youtube_url ?? "",
          spotify_url: s.spotify_url ?? "",
          about_md: s.about_md ?? "",
        }}
      />

      <section aria-labelledby="charts-heading" className="space-y-3 rounded-xl border bg-card p-4 sm:p-6">
        <h2 id="charts-heading" className="text-base font-semibold">Chart positions</h2>
        {entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">Not on any chart yet.</p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {entries.map((e) => (
              <li key={e.id}>
                <Link href={`/admin/charts/${e.chart}/${e.week_start}`} className="font-medium underline-offset-4 hover:underline">
                  {chartLabel(e.chart)}, week of {e.week_start}
                </Link>{" "}
                <span className="text-muted-foreground">— No. {e.position}{e.is_live ? "" : " · pending"}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {me.role === "admin" && (
        <section aria-labelledby="danger-heading" className="space-y-3 rounded-xl border border-destructive/30 p-4 sm:p-6">
          <h2 id="danger-heading" className="text-base font-semibold text-destructive">Danger zone</h2>
          <ConfirmDialog triggerLabel="Delete" title="Delete this song?" confirmLabel="Confirm delete" action={deleteSong} hidden={{ id: s.id }} requireText={s.slug}>
            <p>{s.title}. Its pending chart positions go too.</p>
            <p>This can&apos;t be undone.</p>
          </ConfirmDialog>
        </section>
      )}
    </div>
  );
}

export default function EditSongPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EditSongBody {...props} />
    </Suspense>
  );
}
