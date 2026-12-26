import { Suspense } from "react";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { likeTerm, pageFrom, PAGE_SIZE, param, rangeFor } from "@/lib/admin/list";
import { formatDate } from "@/lib/format";
import { SOURCE_TYPES, sourceTypeLabel } from "@/lib/sources";
import * as t from "@/lib/admin/table";
import { PageHeader } from "@/components/admin/PageHeader";
import { isLinkOk, linkStatusText } from "@/lib/admin/link-check";
import { FilterBar, FilterInput, FilterSelect } from "@/components/admin/FilterBar";
import { Pagination } from "@/components/admin/Pagination";
import { NoticeBanner } from "@/components/admin/StatusBanner";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Sources" };

type Row = {
  id: string;
  url: string;
  domain: string | null;
  publisher: string;
  page_title: string | null;
  source_type: string;
  used_by: number;
  last_checked_at: string | null;
  last_status: number | null;
};

// PRD 8.15 Source library
async function SourcesPageBody({ searchParams }: PageProps<"/admin/sources">) {
  await requireStaff();
  const sp = await searchParams;
  const q = param(sp, "q");
  const type = param(sp, "type");
  const domain = param(sp, "domain");
  const broken = param(sp, "broken");
  const page = pageFrom(sp);

  const supabase = await createClient();
  let query = supabase
    .from("source_library")
    .select("id, url, domain, publisher, page_title, source_type, used_by, last_checked_at, last_status", { count: "exact" });
  if (q) {
    const term = likeTerm(q);
    query = query.or(`publisher.ilike."%${term}%",page_title.ilike."%${term}%",url.ilike."%${term}%"`);
  }
  if (SOURCE_TYPES.some((s) => s.value === type)) query = query.eq("source_type", type);
  if (domain) query = query.ilike("domain", `%${likeTerm(domain.toLowerCase())}%`);
  if (broken === "1") query = query.not("last_status", "is", null).or("last_status.lt.200,last_status.gt.299");
  if (broken === "0") query = query.or("last_status.is.null,and(last_status.gte.200,last_status.lte.299)");

  const [from, to] = rangeFor(page);
  const { data, count, error } = await query.order("updated_at", { ascending: false }).range(from, to);
  const rows = (data ?? []) as Row[];
  const total = count ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sources"
        description="One shared library: each page is stored once and reused across posts and movies."
        actions={
          <Button asChild className="h-9 px-4">
            <Link href="/admin/sources/new" data-testid="new-source">
              <Plus className="size-4" aria-hidden="true" />
              New source
            </Link>
          </Button>
        }
      />

      {param(sp, "deleted") === "1" && <NoticeBanner tone="success">Source deleted.</NoticeBanner>}

      <FilterBar action="/admin/sources" hasFilters={Boolean(q || type || domain || broken)}>
        <FilterInput label="Search" name="q" defaultValue={q} placeholder="Publisher, title or URL" />
        <FilterSelect label="Type" name="type" defaultValue={type} options={SOURCE_TYPES.map((s) => ({ value: s.value, label: sourceTypeLabel(s.value) }))} />
        <FilterInput label="Domain" name="domain" defaultValue={domain} placeholder="sacnilk.com" />
        <FilterSelect label="Link status" name="broken" defaultValue={broken} options={[{ value: "1", label: "Broken" }, { value: "0", label: "Working or not checked" }]} />
      </FilterBar>

      {error && <NoticeBanner tone="error">Couldn&apos;t load sources. Reload the page.</NoticeBanner>}

      <p className="text-xs text-muted-foreground" role="status">
        {total} {total === 1 ? "source" : "sources"}
        {total > PAGE_SIZE && ` · page ${page} of ${Math.ceil(total / PAGE_SIZE)}`}
      </p>

      <div className={t.tableWrap}>
        <table className={t.table}>
          <thead className={t.thead}>
            <tr>
              <th scope="col" className={t.th}>Publisher</th>
              <th scope="col" className={t.th}>Title</th>
              <th scope="col" className={t.th}>Domain</th>
              <th scope="col" className={t.th}>Type</th>
              <th scope="col" className={t.th}>Used by</th>
              <th scope="col" className={t.th}>Last link check</th>
              <th scope="col" className={t.th}>Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((s) => (
              <tr key={s.id} className={t.tr}>
                <td className={`${t.tdTitle} font-medium`}>{s.publisher}</td>
                <td data-label="Title" className={`${t.td} max-w-xs`}>
                  <span className="line-clamp-2">{s.page_title ?? <span className="text-muted-foreground">—</span>}</span>
                </td>
                <td data-label="Domain" className={`${t.td} max-md:break-all`}>
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className={t.rowLink}>
                    {s.domain}
                  </a>
                </td>
                <td data-label="Type" className={`${t.td} md:whitespace-nowrap`}>{sourceTypeLabel(s.source_type)}</td>
                <td data-label="Used by" className={`${t.td} tabular-nums`}>{s.used_by}</td>
                <td data-label="Last link check" className={`${t.td} md:whitespace-nowrap`}>
                  {s.last_checked_at ? (
                    <span className={isLinkOk(s.last_status) ? "" : "text-destructive"}>
                      {linkStatusText(s.last_status)} · {formatDate(s.last_checked_at)}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">Not checked</span>
                  )}
                </td>
                <td className={t.tdActions}>
                  <Link href={`/admin/sources/${s.id}`} className={t.rowLink} aria-label={`Edit source: ${s.publisher}, ${s.domain}`}>
                    Edit
                  </Link>
                </td>
              </tr>
            ))}
            {rows.length === 0 && !error && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                  No sources match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Pagination base="/admin/sources" searchParams={sp} page={page} total={total} pageSize={PAGE_SIZE} />
    </div>
  );
}

// Static frame first; the session and database reads stream in inside
// <Suspense> (Next 16 instant navigations: no uncached data outside a boundary).
export default function SourcesPage(props: PageProps<"/admin/sources">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SourcesPageBody {...props} />
    </Suspense>
  );
}
