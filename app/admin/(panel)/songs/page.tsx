import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { likeTerm, pageFrom, PAGE_SIZE, param, rangeFor } from "@/lib/admin/list";
import { todayIST } from "@/lib/format";
import { labelOf, LANGUAGES } from "@/lib/movies";
import { songsWeekStart } from "@/lib/admin/release";
import { CHARTS, chartLabel } from "@/lib/admin/songs";
import * as t from "@/lib/admin/table";
import { PageHeader } from "@/components/admin/PageHeader";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { FilterBar, FilterInput } from "@/components/admin/FilterBar";
import { Pagination } from "@/components/admin/Pagination";
import { NoticeBanner } from "@/components/admin/StatusBanner";
import { Section } from "@/components/admin/editor/EditorBits";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Songs & charts" };

type Song = { id: string; title: string; slug: string; language: string; singers: string[]; album_title: string | null; movies: { title: string; year: number } | null };
type Entry = { chart: string; week_start: string; is_live: boolean };

// PRD 8.13 Songs and charts
async function SongsPageBody({ searchParams }: PageProps<"/admin/songs">) {
  await requireStaff();
  const sp = await searchParams;
  const q = param(sp, "q");
  const page = pageFrom(sp);
  const thisWeek = songsWeekStart(todayIST());
  const supabase = await createClient();

  let query = supabase.from("songs").select("id, title, slug, language, singers, album_title, movies(title, year)", { count: "exact" });
  if (q) {
    const term = likeTerm(q);
    query = query.or(`title.ilike."%${term}%",slug.ilike."%${term}%",album_title.ilike."%${term}%"`);
  }
  const [from, to] = rangeFor(page);
  const [songsRes, entriesRes, editionsRes] = await Promise.all([
    query.order("updated_at", { ascending: false }).range(from, to),
    supabase.from("chart_entries").select("chart, week_start, is_live").order("week_start", { ascending: false }).limit(3000),
    supabase.from("editions").select("period_start, status").eq("edition_type", "songs_week").order("period_start", { ascending: false }).limit(20),
  ]);
  const songs = (songsRes.data ?? []) as unknown as Song[];
  const total = songsRes.count ?? 0;

  // Recent chart weeks with live / total counts.
  const weeks = new Map<string, { chart: string; week: string; live: number; total: number }>();
  for (const e of (entriesRes.data ?? []) as Entry[]) {
    const k = `${e.chart}|${e.week_start}`;
    const w = weeks.get(k) ?? { chart: e.chart, week: e.week_start, live: 0, total: 0 };
    w.total++;
    if (e.is_live) w.live++;
    weeks.set(k, w);
  }
  const recentWeeks = [...weeks.values()].slice(0, 12);
  const editionStatus = new Map(((editionsRes.data ?? []) as { period_start: string; status: string }[]).map((e) => [e.period_start, e.status]));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Songs & charts"
        description="Songs (reference data, no lyrics), weekly chart positions and the “Trending songs this week” edition."
        actions={
          <Button asChild className="h-9 px-4">
            <Link href="/admin/songs/new" data-testid="new-song">
              <Plus className="size-4" aria-hidden="true" />
              New song
            </Link>
          </Button>
        }
      />
      {param(sp, "deleted") === "1" && <NoticeBanner tone="success">Song deleted.</NoticeBanner>}

      <Section id="weeks" title="Chart weeks" description={`Weeks start on a Monday. This week starts ${thisWeek}.`}>
        <div className="flex flex-wrap gap-2">
          {CHARTS.map((c) => (
            <Button key={c.value} asChild variant="outline" className="h-9">
              <Link href={`/admin/charts/${c.value}/${thisWeek}`}>{c.label}: this week</Link>
            </Button>
          ))}
          <Button asChild variant="outline" className="h-9">
            <Link href={`/admin/songs/weeks/${thisWeek}`}>Songs edition: this week{editionStatus.get(thisWeek) ? ` (${editionStatus.get(thisWeek)})` : ""}</Link>
          </Button>
        </div>
        <form action="/admin/songs/go" className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="mb-1 block font-medium">Chart</span>
            <select name="chart" className="h-9 rounded-md border bg-background px-2" defaultValue="youtube_india">
              {CHARTS.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Any day in the week</span>
            <input type="date" name="date" defaultValue={thisWeek} className="h-9 rounded-md border bg-background px-2" />
          </label>
          <Button type="submit" variant="secondary" className="h-9">Open week</Button>
        </form>
        {recentWeeks.length > 0 && (
          <ul className="space-y-1 text-sm">
            {recentWeeks.map((w) => (
              <li key={`${w.chart}-${w.week}`}>
                <Link href={`/admin/charts/${w.chart}/${w.week}`} className="font-medium underline-offset-4 hover:underline">
                  {chartLabel(w.chart)}, week of {w.week}
                </Link>{" "}
                <span className="text-muted-foreground">
                  — {w.live} live / {w.total} · edition {editionStatus.get(w.week) ?? "not started"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <FilterBar action="/admin/songs" hasFilters={Boolean(q)}>
        <FilterInput label="Search songs" name="q" defaultValue={q} placeholder="Title, slug or album" />
      </FilterBar>
      {songsRes.error && <NoticeBanner tone="error">Couldn&apos;t load songs. Reload the page.</NoticeBanner>}

      <div className={t.tableWrap}>
        <table className={t.table}>
          <thead className={t.thead}>
            <tr>
              <th scope="col" className={t.th}>Song</th>
              <th scope="col" className={t.th}>Movie or album</th>
              <th scope="col" className={t.th}>Singers</th>
              <th scope="col" className={t.th}>Language</th>
              <th scope="col" className={t.th}>Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {songs.map((s) => (
              <tr key={s.id} className={t.tr}>
                <td className={`${t.tdTitle} font-medium`}>
                  <Link href={`/admin/songs/${s.id}`} className="underline-offset-4 hover:underline">{s.title}</Link>
                </td>
                <td data-label="Movie or album" className={t.td}>{s.movies ? `${s.movies.title} (${s.movies.year})` : (s.album_title ?? "—")}</td>
                <td data-label="Singers" className={t.td}>{s.singers.join(", ") || "—"}</td>
                <td data-label="Language" className={t.td}>{labelOf(LANGUAGES, s.language)}</td>
                <td className={t.tdActions}>
                  <Link href={`/admin/songs/${s.id}`} className={t.rowLink} aria-label={`Edit song: ${s.title}`}>Edit</Link>
                </td>
              </tr>
            ))}
            {songs.length === 0 && !songsRes.error && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">{q ? "No songs match this search." : "No songs yet."}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Pagination base="/admin/songs" searchParams={sp} page={page} total={total} pageSize={PAGE_SIZE} />
    </div>
  );
}

export default function SongsPage(props: PageProps<"/admin/songs">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SongsPageBody {...props} />
    </Suspense>
  );
}
