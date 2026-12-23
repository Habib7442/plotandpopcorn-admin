import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { likeTerm, pageFrom, PAGE_SIZE, param, rangeFor } from "@/lib/admin/list";
import { formatIST } from "@/lib/format";
import * as t from "@/lib/admin/table";
import { PageHeader } from "@/components/admin/PageHeader";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { FilterBar, FilterInput, FilterSelect } from "@/components/admin/FilterBar";
import { Pagination } from "@/components/admin/Pagination";
import { NoticeBanner } from "@/components/admin/StatusBanner";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Redirects" };

type Row = { id: string; from_path: string; to_path: string | null; code: number; hits: number; created_at: string; profiles: { display_name: string | null } | null };

// PRD 8.19 Redirects
async function RedirectsPageBody({ searchParams }: PageProps<"/admin/redirects">) {
  const me = await requireStaff();
  const sp = await searchParams;
  const q = param(sp, "q");
  const code = param(sp, "code");
  const page = pageFrom(sp);

  const supabase = await createClient();
  let query = supabase.from("redirects").select("id, from_path, to_path, code, hits, created_at, profiles(display_name)", { count: "exact" });
  if (q) {
    const term = likeTerm(q);
    query = query.or(`from_path.ilike."%${term}%",to_path.ilike."%${term}%"`);
  }
  if (code === "301" || code === "410") query = query.eq("code", Number(code));
  const [from, to] = rangeFor(page);
  const { data, count, error } = await query.order("created_at", { ascending: false }).range(from, to);
  const rows = (data ?? []) as unknown as Row[];
  const total = count ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Redirects"
        description="Made automatically when a live page's slug changes (301) or a live page is archived (410). Admins can add more."
        actions={
          me.role === "admin" ? (
            <Button asChild className="h-9 px-4">
              <Link href="/admin/redirects/new" data-testid="new-redirect">
                <Plus className="size-4" aria-hidden="true" />
                New redirect
              </Link>
            </Button>
          ) : undefined
        }
      />
      {param(sp, "deleted") === "1" && <NoticeBanner tone="success">Redirect deleted.</NoticeBanner>}
      <FilterBar action="/admin/redirects" hasFilters={Boolean(q || code)}>
        <FilterInput label="Search" name="q" defaultValue={q} placeholder="Part of a path" />
        <FilterSelect label="Code" name="code" defaultValue={code} options={[{ value: "301", label: "301" }, { value: "410", label: "410" }]} />
      </FilterBar>
      {error && <NoticeBanner tone="error">Couldn&apos;t load redirects. Reload the page.</NoticeBanner>}
      <p className="text-xs text-muted-foreground" role="status">
        {total} {total === 1 ? "redirect" : "redirects"}
        {total > PAGE_SIZE && ` · page ${page} of ${Math.ceil(total / PAGE_SIZE)}`}
      </p>
      <div className={t.tableWrap}>
        <table className={t.table}>
          <thead className={t.thead}>
            <tr>
              <th scope="col" className={t.th}>From path</th>
              <th scope="col" className={t.th}>To path</th>
              <th scope="col" className={t.th}>Code</th>
              <th scope="col" className={t.th}>Created by</th>
              <th scope="col" className={t.th}>Created at</th>
              <th scope="col" className={t.th}>Hits</th>
              {me.role === "admin" && <th scope="col" className={t.th}>Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => (
              <tr key={r.id} className={t.tr}>
                <td className={`${t.tdTitle} font-mono text-xs break-all`}>{r.from_path}</td>
                <td data-label="To path" className={`${t.td} font-mono text-xs break-all`}>{r.to_path ?? <span className="text-muted-foreground">—</span>}</td>
                <td data-label="Code" className={t.td}>{r.code}</td>
                <td data-label="Created by" className={t.td}>{r.profiles?.display_name ?? "System"}</td>
                <td data-label="Created at" className={`${t.td} md:whitespace-nowrap`}>{formatIST(r.created_at)}</td>
                <td data-label="Hits" className={`${t.td} tabular-nums`}>{r.hits}</td>
                {me.role === "admin" && (
                  <td className={t.tdActions}>
                    <Link href={`/admin/redirects/${r.id}`} className={t.rowLink} aria-label={`Edit redirect from ${r.from_path}`}>
                      Edit
                    </Link>
                  </td>
                )}
              </tr>
            ))}
            {rows.length === 0 && !error && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                  No redirects yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Pagination base="/admin/redirects" searchParams={sp} page={page} total={total} pageSize={PAGE_SIZE} />
    </div>
  );
}

export default function RedirectsPage(props: PageProps<"/admin/redirects">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <RedirectsPageBody {...props} />
    </Suspense>
  );
}
