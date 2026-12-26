import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/admin/db";
import { PAGE_SIZE, likeTerm, pageFrom, param } from "@/lib/admin/list";
import * as t from "@/lib/admin/table";
import { scoreOutOf10 } from "@/lib/admin/release";
import { PageHeader } from "@/components/admin/PageHeader";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { FilterBar, FilterInput, FilterSelect } from "@/components/admin/FilterBar";
import { Pagination } from "@/components/admin/Pagination";
import { StatusBadge } from "@/components/admin/editor/EditorBits";
import { OpenMovie } from "@/components/admin/OpenMovie";

export const metadata: Metadata = { title: "Reviews roundups" };

type MovieRow = { id: string; title: string; year: number; roundup_status: string };
type Stat = { count: number; pending: number; scores: number[] };

// PRD 8.9 list: movies with review rows (or a roundup status set).
async function ReviewsBody({ searchParams }: PageProps<"/admin/reviews">) {
  await requireStaff();
  const sp = await searchParams;
  const q = param(sp, "q");
  const status = param(sp, "status");
  const page = pageFrom(sp);
  const supabase = await createClient();

  const [revRes, publishedRes] = await Promise.all([
    supabase.from("reviews").select("movie_id, rating_value, rating_scale, is_live").limit(50000),
    supabase.from("movies").select("id").eq("roundup_status", "published").limit(5000),
  ]);
  const rows = (must(revRes, "reviews") ?? []) as { movie_id: string; rating_value: number | null; rating_scale: number | null; is_live: boolean }[];
  const stats = new Map<string, Stat>();
  for (const r of rows) {
    const s = stats.get(r.movie_id) ?? { count: 0, pending: 0, scores: [] };
    s.count++;
    if (!r.is_live) s.pending++;
    const score = scoreOutOf10(r.rating_value, r.rating_scale);
    if (score !== null) s.scores.push(score);
    stats.set(r.movie_id, s);
  }
  const ids = [...new Set([...stats.keys(), ...((publishedRes.data ?? []) as { id: string }[]).map((m) => m.id)])];

  let movies: MovieRow[] = [];
  if (ids.length) {
    let query = supabase.from("movies").select("id, title, year, roundup_status").in("id", ids);
    if (q) query = query.ilike("title", `%${likeTerm(q)}%`);
    if (status === "draft" || status === "published") query = query.eq("roundup_status", status);
    movies = (must(await query.order("year", { ascending: false }).order("title").limit(5000), "movies") ?? []) as MovieRow[];
  }
  if (status === "pending") movies = movies.filter((m) => (stats.get(m.id)?.pending ?? 0) > 0);
  const total = movies.length;
  const shown = movies.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-6">
      <PageHeader title="Reviews roundups" description="What critics said, per movie: one line each in our words, linked to the review. Lines stay pending until published." />
      <section aria-labelledby="open-heading" className="rounded-xl border p-4">
        <h2 id="open-heading" className="mb-3 text-sm font-semibold">Start or open a roundup</h2>
        <OpenMovie base="reviews" />
      </section>
      <FilterBar action="/admin/reviews" hasFilters={Boolean(q || status)}>
        <FilterInput label="Search" name="q" defaultValue={q} placeholder="Movie title" />
        <FilterSelect
          label="Show"
          name="status"
          defaultValue={status}
          options={[
            { value: "pending", label: "With pending lines" },
            { value: "published", label: "Roundup published" },
            { value: "draft", label: "Roundup draft" },
          ]}
        />
      </FilterBar>
      <p className="text-xs text-muted-foreground" role="status">
        {total} {total === 1 ? "roundup" : "roundups"}
      </p>
      <div className={t.tableWrap}>
        <table className={t.table}>
          <thead className={t.thead}>
            <tr>
              <th scope="col" className={t.th}>Movie</th>
              <th scope="col" className={t.th}>Reviews</th>
              <th scope="col" className={t.th}>Pending</th>
              <th scope="col" className={t.th}>Average score</th>
              <th scope="col" className={t.th}>Roundup status</th>
              <th scope="col" className={t.th}>Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {shown.map((m) => {
              const s = stats.get(m.id);
              const avg = s?.scores.length ? (s.scores.reduce((a, b) => a + b, 0) / s.scores.length).toFixed(1) : null;
              return (
                <tr key={m.id} className={t.tr}>
                  <td className={`${t.tdTitle} font-medium`}>{m.title} ({m.year})</td>
                  <td data-label="Reviews" className={`${t.td} tabular-nums`}>{s?.count ?? 0}</td>
                  <td data-label="Pending" className={`${t.td} tabular-nums`}>{s?.pending ? <span className="font-medium text-warning">{s.pending}</span> : 0}</td>
                  <td data-label="Average score" className={`${t.td} tabular-nums`}>{avg ? `${avg}/10` : "—"}</td>
                  <td data-label="Roundup status" className={t.td}><StatusBadge status={m.roundup_status} /></td>
                  <td className={t.tdActions}>
                    <Link href={`/admin/movies/${m.id}/reviews`} className={t.rowLink}>
                      Open roundup<span className="sr-only"> for {m.title}</span>
                    </Link>
                  </td>
                </tr>
              );
            })}
            {shown.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">No roundups yet. Pick a movie above to start one.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">The average is for the panel only. The public site never shows an aggregate rating.</p>
      <Pagination base="/admin/reviews" searchParams={sp} page={page} total={total} pageSize={PAGE_SIZE} />
    </div>
  );
}

export default function ReviewsPage(props: PageProps<"/admin/reviews">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ReviewsBody {...props} />
    </Suspense>
  );
}
