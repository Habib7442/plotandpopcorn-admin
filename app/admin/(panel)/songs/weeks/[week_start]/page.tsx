import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/admin/db";
import { siteOrigin } from "@/lib/admin/editor";
import { MEDIA_COLUMNS, mediaItem } from "@/lib/admin/picker-items";
import { isoToIst } from "@/lib/format";
import { isMonday, sitePaths, weekLabel, weekRangeText } from "@/lib/admin/release";
import { CHARTS, chartLabel } from "@/lib/admin/songs";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { EditorHeader } from "@/components/admin/editor/EditorHeader";
import { NoticeBanner } from "@/components/admin/StatusBanner";
import { EditionForm } from "@/components/admin/EditionForm";

type Props = PageProps<"/admin/songs/weeks/[week_start]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { week_start } = await params;
  return { title: isMonday(week_start) ? `Songs weekly edition: ${weekLabel(week_start)}` : "Week not found" };
}

type Entry = { chart: string; position: number; is_live: boolean; songs: { id: string; title: string } | null };

// PRD 8.13: "Trending songs this week" is a weekly edition like OTT's.
async function SongsWeekBody({ params }: Props) {
  await requireStaff();
  const { week_start: week } = await params;
  if (!isMonday(week)) notFound();
  const supabase = await createClient();
  const [edRes, entRes, origin] = await Promise.all([
    supabase
      .from("editions")
      .select(`id, title, intro_md, status, publish_at, updated_at, seo_title, meta_description, canonical_url, schema_type, noindex, og:media!editions_og_image_id_fkey(${MEDIA_COLUMNS}), edition_items(song_id, position)`)
      .eq("edition_type", "songs_week")
      .eq("period_start", week)
      .maybeSingle(),
    supabase.from("chart_entries").select("chart, position, is_live, songs(id, title)").eq("week_start", week).order("position"),
    siteOrigin(supabase),
  ]);
  const ed = must(edRes, "the songs edition") as unknown as {
    id: string; title: string; intro_md: string | null; status: string; publish_at: string | null; updated_at: string;
    seo_title: string | null; meta_description: string | null; canonical_url: string | null; schema_type: string; noindex: boolean;
    og: Parameters<typeof mediaItem>[0]; edition_items: { song_id: string | null; position: number }[];
  } | null;
  const entries = (must(entRes, "this week's chart positions") ?? []) as unknown as Entry[];
  const scheduledAt = ed?.publish_at ? isoToIst(ed.publish_at) : null;

  // One pick option per song: its best position across charts.
  const best = new Map<string, { title: string; chart: string; position: number }>();
  for (const e of entries) {
    if (!e.songs) continue;
    const b = best.get(e.songs.id);
    if (!b || e.position < b.position) best.set(e.songs.id, { title: e.songs.title, chart: e.chart, position: e.position });
  }
  const perChart = CHARTS.map((c) => ({ ...c, live: entries.filter((e) => e.chart === c.value && e.is_live).length, total: entries.filter((e) => e.chart === c.value).length }));

  return (
    <div className="max-w-4xl space-y-6">
      <EditorHeader
        back={{ href: "/admin/songs", label: "Songs & charts" }}
        title={`Songs weekly edition: ${weekLabel(week)}`}
        status={ed?.status ?? "draft"}
        liveUrl={`${origin}${sitePaths.songsWeek(week)}`}
        updatedAt={ed?.updated_at}
        extra={ed?.status === "scheduled" && scheduledAt ? <span>Goes live {scheduledAt.date} at {scheduledAt.time} IST</span> : undefined}
      />
      {!ed && <NoticeBanner tone="info">Not started yet. Save a draft to start this week&apos;s edition.</NoticeBanner>}
      <ul className="space-y-1 text-sm text-muted-foreground">
        {perChart.map((c) => (
          <li key={c.value}>
            <Link href={`/admin/charts/${c.value}/${week}`} className="font-medium text-foreground underline underline-offset-4">{chartLabel(c.value)}</Link>: {c.live} live of {c.total}
          </li>
        ))}
      </ul>
      <EditionForm
        editionType="songs_week"
        periodStart={week}
        status={ed?.status ?? null}
        pickOptions={[...best.entries()].sort((a, b) => a[1].position - b[1].position).map(([id, b]) => ({ value: id, label: `${b.title} · No. ${b.position} on ${chartLabel(b.chart)}` }))}
        initial={{
          title: ed?.title ?? `Trending songs this week: ${weekRangeText(week)}`,
          intro_md: ed?.intro_md ?? "",
          picks: (ed?.edition_items ?? []).filter((i) => i.song_id).sort((a, b) => a.position - b.position).map((i) => i.song_id!),
          publish_date: scheduledAt?.date ?? week,
          publish_time: scheduledAt?.time ?? "09:00",
          seo: {
            seo_title: ed?.seo_title ?? "",
            meta_description: ed?.meta_description ?? "",
            og_image: mediaItem(ed?.og),
            canonical_url: ed?.canonical_url ?? "",
            schema_type: ed?.schema_type === "CollectionPage" ? "CollectionPage" : "ItemList",
            noindex: ed?.noindex ?? false,
          },
        }}
      />
    </div>
  );
}

export default function SongsWeekPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SongsWeekBody {...props} />
    </Suspense>
  );
}
