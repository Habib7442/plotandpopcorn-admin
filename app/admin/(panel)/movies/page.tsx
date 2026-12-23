import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { likeTerm, pageFrom, PAGE_SIZE, param, rangeFor } from "@/lib/admin/list";
import { publicPath, siteOrigin } from "@/lib/admin/editor";
import { formatDate, isIsoDate } from "@/lib/format";
import { INDUSTRIES, KINDS, labelOf, RELEASE_STATUSES } from "@/lib/movies";
import * as t from "@/lib/admin/table";
import { PageHeader } from "@/components/admin/PageHeader";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { FilterBar, FilterInput, FilterSelect } from "@/components/admin/FilterBar";
import { Pagination } from "@/components/admin/Pagination";
import { NoticeBanner } from "@/components/admin/StatusBanner";
import { StatusBadge } from "@/components/admin/editor/EditorBits";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Movies & series" };

const STATUSES = [
  { value: "draft", label: "Draft" },
  { value: "published", label: "Published" },
  { value: "archived", label: "Archived" },
];
const MISSING = [
  { value: "synopsis", label: "Synopsis" },
  { value: "trailer", label: "Trailer" },
  { value: "cast", label: "Cast" },
  { value: "poster", label: "Poster" },
];

type Row = {
  id: string;
  title: string;
  year: number;
  slug: string;
  kind: string;
  industry: string;
  release_date_india: string | null;
  release_date_precision: string;
  release_status: string;
  status: string;
  synopsis_md: string | null;
  poster_media_id: string | null;
  trailer_url: string | null;
  runtime_minutes: number | null;
  certificate: string | null;
  credits: { count: number }[];
  msources: { count: number }[];
};

/** Percent of key fields filled (PRD 8.4 Completeness). */
function completeness(m: Row): { pct: number; missing: string[] } {
  const items: [string, boolean][] = [
    ["synopsis", (m.synopsis_md?.length ?? 0) >= 40],
    ["poster", Boolean(m.poster_media_id)],
    ["trailer", Boolean(m.trailer_url)],
    ["release date", Boolean(m.release_date_india)],
    ["runtime", Boolean(m.runtime_minutes)],
    ["certificate", Boolean(m.certificate)],
    ["cast", (m.credits[0]?.count ?? 0) > 0],
    ["sources", (m.msources[0]?.count ?? 0) > 0],
  ];
  const missing = items.filter(([, ok]) => !ok).map(([k]) => k);
  return { pct: Math.round(((items.length - missing.length) / items.length) * 100), missing };
}

// PRD 8.4 Movies & series list
async function MoviesPageBody({ searchParams }: PageProps<"/admin/movies">) {
  await requireStaff();
  const sp = await searchParams;
  const q = param(sp, "q");
  const kind = param(sp, "kind");
  const industry = param(sp, "industry");
  const release_status = param(sp, "release_status");
  const status = param(sp, "status");
  const from = param(sp, "from");
  const to = param(sp, "to");
  const missing = param(sp, "missing");
  const page = pageFrom(sp);

  const supabase = await createClient();
  const select =
    "id, title, year, slug, kind, industry, release_date_india, release_date_precision, release_status, status, synopsis_md, poster_media_id, trailer_url, runtime_minutes, certificate, credits:movie_credits(count), msources:movie_sources(count)" +
    (missing === "cast" ? ", nocast:movie_credits(id)" : "");
  let query = supabase.from("movies").select(select, { count: "exact" });
  if (q) {
    const term = likeTerm(q);
    query = query.or(`title.ilike."%${term}%",original_title.ilike."%${term}%",slug.ilike."%${term}%"`);
  }
  if (KINDS.some((k) => k.value === kind)) query = query.eq("kind", kind);
  if (INDUSTRIES.some((k) => k.value === industry)) query = query.eq("industry", industry);
  if (RELEASE_STATUSES.some((k) => k.value === release_status)) query = query.eq("release_status", release_status);
  if (STATUSES.some((s) => s.value === status)) query = query.eq("status", status);
  if (isIsoDate(from)) query = query.gte("release_date_india", from);
  if (isIsoDate(to)) query = query.lte("release_date_india", to);
  if (missing === "synopsis") query = query.or("synopsis_md.is.null,synopsis_md.eq.");
  if (missing === "trailer") query = query.is("trailer_url", null);
  if (missing === "poster") query = query.is("poster_media_id", null);
  if (missing === "cast") query = query.is("nocast", null);

  const [rFrom, rTo] = rangeFor(page);
  const { data, count, error } = await query.order("year", { ascending: false }).order("title").range(rFrom, rTo);
  const rows = (data ?? []) as unknown as Row[];
  const total = count ?? 0;
  const origin = await siteOrigin(supabase);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Movies & series"
        description="Films, series, documentaries and shorts, with cast, release dates and where to watch."
        actions={
          <Button asChild className="h-9 px-4">
            <Link href="/admin/movies/new" data-testid="new-movie">
              <Plus className="size-4" aria-hidden="true" />
              New movie or series
            </Link>
          </Button>
        }
      />
      {param(sp, "deleted") === "1" && <NoticeBanner tone="success">Movie deleted.</NoticeBanner>}

      <FilterBar action="/admin/movies" hasFilters={Boolean(q || kind || industry || release_status || status || from || to || missing)}>
        <FilterInput label="Search" name="q" defaultValue={q} placeholder="Title or slug" />
        <FilterSelect label="Kind" name="kind" defaultValue={kind} options={KINDS} />
        <FilterSelect label="Industry" name="industry" defaultValue={industry} options={INDUSTRIES} />
        <FilterSelect label="Release status" name="release_status" defaultValue={release_status} options={RELEASE_STATUSES} />
        <FilterSelect label="Page status" name="status" defaultValue={status} options={STATUSES} />
        <FilterInput label="Release from" name="from" defaultValue={from} placeholder="YYYY-MM-DD" />
        <FilterInput label="Release to" name="to" defaultValue={to} placeholder="YYYY-MM-DD" />
        <FilterSelect label="Missing" name="missing" defaultValue={missing} options={MISSING} />
      </FilterBar>

      {error && <NoticeBanner tone="error">Couldn&apos;t load movies. Reload the page.</NoticeBanner>}

      <p className="text-xs text-muted-foreground" role="status">
        {total} {total === 1 ? "title" : "titles"}
        {total > PAGE_SIZE && ` · page ${page} of ${Math.ceil(total / PAGE_SIZE)}`}
      </p>

      <div className={t.tableWrap}>
        <table className={t.table}>
          <thead className={t.thead}>
            <tr>
              <th scope="col" className={t.th}>Title</th>
              <th scope="col" className={t.th}>Kind</th>
              <th scope="col" className={t.th}>Industry</th>
              <th scope="col" className={t.th}>Release (India)</th>
              <th scope="col" className={t.th}>Release status</th>
              <th scope="col" className={t.th}>Page status</th>
              <th scope="col" className={t.th}>Completeness</th>
              <th scope="col" className={t.th}>Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((m) => {
              const c = completeness(m);
              return (
                <tr key={m.id} className={t.tr}>
                  <td className={`${t.tdTitle} font-medium`}>
                    <Link href={`/admin/movies/${m.id}`} className="underline-offset-4 hover:underline">
                      {m.title} ({m.year})
                    </Link>
                  </td>
                  <td data-label="Kind" className={t.td}>{labelOf(KINDS, m.kind)}</td>
                  <td data-label="Industry" className={t.td}>{labelOf(INDUSTRIES, m.industry)}</td>
                  <td data-label="Release (India)" className={`${t.td} md:whitespace-nowrap`}>
                    {m.release_date_india ? (
                      <>
                        {formatDate(m.release_date_india)}
                        {m.release_date_precision !== "day" && <span className="text-muted-foreground"> ({m.release_date_precision})</span>}
                      </>
                    ) : (
                      <span className="text-muted-foreground">TBA</span>
                    )}
                  </td>
                  <td data-label="Release status" className={t.td}>{labelOf(RELEASE_STATUSES, m.release_status)}</td>
                  <td data-label="Page status" className={t.td}>
                    <StatusBadge status={m.status} />
                  </td>
                  <td data-label="Completeness" className={`${t.td} tabular-nums`} title={c.missing.length ? `Missing: ${c.missing.join(", ")}` : "Complete"}>
                    {c.pct}%
                    {c.missing.length > 0 && <span className="sr-only">, missing {c.missing.join(", ")}</span>}
                  </td>
                  <td className={t.tdActions}>
                    <span className="flex flex-wrap gap-x-3 gap-y-1">
                      <Link href={`/admin/movies/${m.id}`} className={t.rowLink} aria-label={`Edit: ${m.title} (${m.year})`}>
                        Edit
                      </Link>
                      {m.status === "published" && (
                        <a href={`${origin}${publicPath("movies", m.slug)}`} target="_blank" rel="noopener noreferrer" className={t.rowLink} aria-label={`View live: ${m.title}`}>
                          View live
                        </a>
                      )}
                    </span>
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && !error && (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">
                  No movies match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Pagination base="/admin/movies" searchParams={sp} page={page} total={total} pageSize={PAGE_SIZE} />
    </div>
  );
}

export default function MoviesPage(props: PageProps<"/admin/movies">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MoviesPageBody {...props} />
    </Suspense>
  );
}
