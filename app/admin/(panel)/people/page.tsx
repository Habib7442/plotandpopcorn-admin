import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { likeTerm, pageFrom, PAGE_SIZE, param, rangeFor } from "@/lib/admin/list";
import { siteOrigin, publicPath } from "@/lib/admin/editor";
import { formatDate } from "@/lib/format";
import * as t from "@/lib/admin/table";
import { PageHeader } from "@/components/admin/PageHeader";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { FilterBar, FilterInput, FilterSelect } from "@/components/admin/FilterBar";
import { Pagination } from "@/components/admin/Pagination";
import { NoticeBanner } from "@/components/admin/StatusBanner";
import { StatusBadge } from "@/components/admin/editor/EditorBits";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "People" };

const STATUSES = [
  { value: "draft", label: "Draft" },
  { value: "published", label: "Published" },
  { value: "archived", label: "Archived" },
];

const ROLE_LABEL: Record<string, string> = {
  actor: "Actor",
  director: "Director",
  producer: "Producer",
  writer: "Writer",
  music_director: "Music director",
  cinematographer: "Cinematographer",
  editor: "Editor",
  other: "Crew",
};

type Row = { id: string; name: string; slug: string; status: string; updated_at: string };
type Credit = { person_id: string; role: string; billing_order: number; movies: { title: string; year: number } | null };

// PRD 8.6 People list
async function PeoplePageBody({ searchParams }: PageProps<"/admin/people">) {
  await requireStaff();
  const sp = await searchParams;
  const q = param(sp, "q");
  const status = param(sp, "status");
  const page = pageFrom(sp);

  const supabase = await createClient();
  let query = supabase.from("people").select("id, name, slug, status, updated_at", { count: "exact" });
  if (q) {
    const term = likeTerm(q);
    query = query.or(`name.ilike."%${term}%",slug.ilike."%${term}%"`);
  }
  if (STATUSES.some((s) => s.value === status)) query = query.eq("status", status);
  const [from, to] = rangeFor(page);
  const { data, count, error } = await query.order("name").range(from, to);
  const rows = (data ?? []) as Row[];
  const total = count ?? 0;

  // Known for (top-billed credit) and credit counts for this page of people.
  const ids = rows.map((r) => r.id);
  const credits = new Map<string, { count: number; top: Credit | null }>();
  let creditsFailed = false;
  if (ids.length) {
    const res = await supabase
      .from("movie_credits")
      .select("person_id, role, billing_order, movies(title, year)")
      .in("person_id", ids)
      .order("billing_order")
      .limit(5000);
    creditsFailed = Boolean(res.error);
    for (const c of (res.data ?? []) as unknown as Credit[]) {
      const entry = credits.get(c.person_id) ?? { count: 0, top: null };
      entry.count += 1;
      // Best billing wins; on a tie, the newer title.
      const top = entry.top;
      if (!top || c.billing_order < top.billing_order || (c.billing_order === top.billing_order && (c.movies?.year ?? 0) > (top.movies?.year ?? 0))) {
        entry.top = c;
      }
      credits.set(c.person_id, entry);
    }
  }
  const origin = await siteOrigin(supabase);

  return (
    <div className="space-y-6">
      <PageHeader
        title="People"
        description="Actors, directors and crew. Work only: no personal-life details."
        actions={
          <Button asChild className="h-9 px-4">
            <Link href="/admin/people/new" data-testid="new-person">
              <Plus className="size-4" aria-hidden="true" />
              New person
            </Link>
          </Button>
        }
      />
      {param(sp, "deleted") === "1" && <NoticeBanner tone="success">Person deleted.</NoticeBanner>}

      <FilterBar action="/admin/people" hasFilters={Boolean(q || status)}>
        <FilterInput label="Search" name="q" defaultValue={q} placeholder="Name or slug" />
        <FilterSelect label="Status" name="status" defaultValue={status} options={STATUSES} />
      </FilterBar>

      {error && <NoticeBanner tone="error">Couldn&apos;t load people. Reload the page.</NoticeBanner>}
      {creditsFailed && <NoticeBanner tone="error">Couldn&apos;t load credits. &quot;Known for&quot; may be empty.</NoticeBanner>}

      <p className="text-xs text-muted-foreground" role="status">
        {total} {total === 1 ? "person" : "people"}
        {total > PAGE_SIZE && ` · page ${page} of ${Math.ceil(total / PAGE_SIZE)}`}
      </p>

      <div className={t.tableWrap}>
        <table className={t.table}>
          <thead className={t.thead}>
            <tr>
              <th scope="col" className={t.th}>Name</th>
              <th scope="col" className={t.th}>Known for</th>
              <th scope="col" className={t.th}>Credits</th>
              <th scope="col" className={t.th}>Status</th>
              <th scope="col" className={t.th}>Last changed</th>
              <th scope="col" className={t.th}>Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((p) => {
              const c = credits.get(p.id);
              return (
                <tr key={p.id} className={t.tr}>
                  <td className={`${t.tdTitle} font-medium`}>
                    <Link href={`/admin/people/${p.id}`} className="hover:underline underline-offset-4">
                      {p.name}
                    </Link>
                  </td>
                  <td data-label="Known for" className={t.td}>
                    {c?.top?.movies ? (
                      <>
                        {c.top.movies.title} ({c.top.movies.year}) <span className="text-muted-foreground">· {ROLE_LABEL[c.top.role] ?? c.top.role}</span>
                      </>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td data-label="Credits" className={`${t.td} tabular-nums`}>{c?.count ?? 0}</td>
                  <td data-label="Status" className={t.td}>
                    <StatusBadge status={p.status} />
                  </td>
                  <td data-label="Last changed" className={`${t.td} md:whitespace-nowrap`}>{formatDate(p.updated_at)}</td>
                  <td className={t.tdActions}>
                    <span className="flex flex-wrap gap-x-3 gap-y-1">
                      <Link href={`/admin/people/${p.id}`} className={t.rowLink} aria-label={`Edit person: ${p.name}`}>
                        Edit
                      </Link>
                      {p.status === "published" && (
                        <a href={`${origin}${publicPath("people", p.slug)}`} target="_blank" rel="noopener noreferrer" className={t.rowLink} aria-label={`View live: ${p.name}`}>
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
                <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                  No people match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Pagination base="/admin/people" searchParams={sp} page={page} total={total} pageSize={PAGE_SIZE} />
    </div>
  );
}

export default function PeoplePage(props: PageProps<"/admin/people">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PeoplePageBody {...props} />
    </Suspense>
  );
}
