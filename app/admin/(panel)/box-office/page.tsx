import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/admin/db";
import { PAGE_SIZE, likeTerm, pageFrom, param } from "@/lib/admin/list";
import * as t from "@/lib/admin/table";
import { shortDate } from "@/lib/admin/release";
import { PageHeader } from "@/components/admin/PageHeader";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { FilterBar, FilterInput, FilterSelect } from "@/components/admin/FilterBar";
import { Pagination } from "@/components/admin/Pagination";
import { StatusBadge } from "@/components/admin/editor/EditorBits";
import { NoticeBanner } from "@/components/admin/StatusBanner";
import { OpenMovie } from "@/components/admin/OpenMovie";

export const metadata: Metadata = { title: "Box office" };

type MovieRow = { id: string; title: string; year: number; slug: string; release_date_india: string | null; tracker_status: string };
const ID_BATCH = 150;
type Stat = { dates: Set<string>; last: string; pending: number };

// PRD 8.7: movies with at least one box office row or a tracker status set.
async function BoxOfficeBody({ searchParams }: PageProps<"/admin/box-office">) {
  await requireStaff();
  const sp = await searchParams;
  const q = param(sp, "q");
  const status = param(sp, "status");
  const page = pageFrom(sp);
  const supabase = await createClient();

  const [entriesRes, publishedRes] = await Promise.all([
    supabase.from("box_office_entries").select("movie_id, date, is_live").limit(50000),
    supabase.from("movies").select("id").eq("tracker_status", "published").limit(5000),
  ]);
  const entries = (must(entriesRes, "box office rows") ?? []) as { movie_id: string; date: string; is_live: boolean }[];
  const stats = new Map<string, Stat>();
  for (const e of entries) {
    const s = stats.get(e.movie_id) ?? { dates: new Set<string>(), last: "", pending: 0 };
    s.dates.add(e.date);
    if (e.date > s.last) s.last = e.date;
    if (!e.is_live) s.pending++;
    stats.set(e.movie_id, s);
  }
  const ids = [...new Set([...stats.keys(), ...((publishedRes.data ?? []) as { id: string }[]).map((m) => m.id)])];

  // The id filter goes in the URL, so ask in batches to stay under URL limits.
  let movies: MovieRow[] = [];
  for (let i = 0; i < ids.length; i += ID_BATCH) {
    let query = supabase.from("movies").select("id, title, year, slug, release_date_india, tracker_status").in("id", ids.slice(i, i + ID_BATCH));
    if (q) query = query.ilike("title", `%${likeTerm(q)}%`);
    if (status === "draft" || status === "published") query = query.eq("tracker_status", status);
    movies.push(...((must(await query, "movies") ?? []) as MovieRow[]));
  }
  movies.sort((a, b) => (b.release_date_india ?? "").localeCompare(a.release_date_india ?? "") || a.title.localeCompare(b.title));
  if (status === "pending") movies = movies.filter((m) => (stats.get(m.id)?.pending ?? 0) > 0);
  const total = movies.length;
  const shown = movies.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-6">
      <PageHeader title="Box office" description="Trackers per movie. Figures are added on each movie's tracker page and stay pending until published." />
      <section aria-labelledby="open-heading" className="rounded-xl border p-4">
        <h2 id="open-heading" className="mb-3 text-sm font-semibold">Start or open a tracker</h2>
        <OpenMovie base="box-office" />
      </section>
      <FilterBar action="/admin/box-office" hasFilters={Boolean(q || status)}>
        <FilterInput label="Search" name="q" defaultValue={q} placeholder="Movie title" />
        <FilterSelect
          label="Show"
          name="status"
          defaultValue={status}
          options={[
            { value: "pending", label: "With pending rows" },
            { value: "published", label: "Tracker published" },
            { value: "draft", label: "Tracker draft" },
          ]}
        />
      </FilterBar>
      <p className="text-xs text-muted-foreground" role="status">
        {total} {total === 1 ? "tracker" : "trackers"}
      </p>
      {entriesRes.error && <NoticeBanner tone="error">Couldn&apos;t load the rows. Reload the page.</NoticeBanner>}
      <div className={t.tableWrap}>
        <table className={t.table}>
          <thead className={t.thead}>
            <tr>
              <th scope="col" className={t.th}>Movie</th>
              <th scope="col" className={t.th}>Release date</th>
              <th scope="col" className={t.th}>Days tracked</th>
              <th scope="col" className={t.th}>Last row date</th>
              <th scope="col" className={t.th}>Pending rows</th>
              <th scope="col" className={t.th}>Tracker status</th>
              <th scope="col" className={t.th}>Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {shown.map((m) => {
              const s = stats.get(m.id);
              return (
                <tr key={m.id} className={t.tr}>
                  <td className={`${t.tdTitle} font-medium`}>{m.title} ({m.year})</td>
                  <td data-label="Release date" className={`${t.td} whitespace-nowrap`}>{shortDate(m.release_date_india)}</td>
                  <td data-label="Days tracked" className={`${t.td} tabular-nums`}>{s?.dates.size ?? 0}</td>
                  <td data-label="Last row date" className={`${t.td} whitespace-nowrap`}>{shortDate(s?.last || null)}</td>
                  <td data-label="Pending rows" className={`${t.td} tabular-nums`}>{s?.pending ? <span className="font-medium text-warning">{s.pending}</span> : 0}</td>
                  <td data-label="Tracker status" className={t.td}><StatusBadge status={m.tracker_status} /></td>
                  <td className={t.tdActions}>
                    <Link href={`/admin/movies/${m.id}/box-office`} className={t.rowLink}>
                      Open tracker<span className="sr-only"> for {m.title}</span>
                    </Link>
                  </td>
                </tr>
              );
            })}
            {shown.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">No trackers yet. Pick a movie above to start one.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Pagination base="/admin/box-office" searchParams={sp} page={page} total={total} pageSize={PAGE_SIZE} />
    </div>
  );
}

export default function BoxOfficePage(props: PageProps<"/admin/box-office">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BoxOfficeBody {...props} />
    </Suspense>
  );
}
