import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { likeTerm, pageFrom, PAGE_SIZE, param, rangeFor } from "@/lib/admin/list";
import { formatIST } from "@/lib/format";
import { ENTITY_LABEL, loadTargets, type CorrectionEntity } from "@/lib/admin/corrections";
import * as t from "@/lib/admin/table";
import { PageHeader } from "@/components/admin/PageHeader";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { FilterBar, FilterInput, FilterSelect } from "@/components/admin/FilterBar";
import { Pagination } from "@/components/admin/Pagination";
import { NoticeBanner } from "@/components/admin/StatusBanner";

export const metadata: Metadata = { title: "Corrections" };

type Row = { id: string; entity_type: CorrectionEntity; entity_id: string; note: string; is_public: boolean; created_at: string; profiles: { display_name: string | null } | null };

// PRD 8.18 Corrections log
async function CorrectionsPageBody({ searchParams }: PageProps<"/admin/corrections">) {
  const me = await requireStaff();
  const sp = await searchParams;
  const q = param(sp, "q");
  const type = param(sp, "type");
  const visibility = param(sp, "public");
  const page = pageFrom(sp);

  const supabase = await createClient();
  let query = supabase.from("corrections").select("id, entity_type, entity_id, note, is_public, created_at, profiles(display_name)", { count: "exact" });
  if (q) query = query.ilike("note", `%${likeTerm(q)}%`);
  if (type in ENTITY_LABEL) query = query.eq("entity_type", type);
  if (visibility === "yes" || visibility === "no") query = query.eq("is_public", visibility === "yes");
  const [from, to] = rangeFor(page);
  const { data, count, error } = await query.order("created_at", { ascending: false }).range(from, to);
  const rows = (data ?? []) as unknown as Row[];
  const total = count ?? 0;
  const targets = await loadTargets(supabase, rows);
  const isAdmin = me.role === "admin";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Corrections"
        description="Notes added when a published page was corrected. Public notes show under the page and on /corrections. Admins can fix the wording or hide a note."
      />
      <FilterBar action="/admin/corrections" hasFilters={Boolean(q || type || visibility)}>
        <FilterInput label="Search" name="q" defaultValue={q} placeholder="Words in the note" />
        <FilterSelect label="Item" name="type" defaultValue={type} options={Object.entries(ENTITY_LABEL).map(([value, label]) => ({ value, label }))} />
        <FilterSelect label="Public" name="public" defaultValue={visibility} options={[{ value: "yes", label: "Public" }, { value: "no", label: "Hidden" }]} />
      </FilterBar>
      {error && <NoticeBanner tone="error">Couldn&apos;t load corrections. Reload the page.</NoticeBanner>}
      <p className="text-xs text-muted-foreground" role="status">
        {total} {total === 1 ? "correction" : "corrections"}
        {total > PAGE_SIZE && ` · page ${page} of ${Math.ceil(total / PAGE_SIZE)}`}
      </p>
      <div className={t.tableWrap}>
        <table className={t.table}>
          <thead className={t.thead}>
            <tr>
              <th scope="col" className={t.th}>Date</th>
              <th scope="col" className={t.th}>Item</th>
              <th scope="col" className={t.th}>Note</th>
              <th scope="col" className={t.th}>Actor</th>
              <th scope="col" className={t.th}>Public</th>
              {isAdmin && <th scope="col" className={t.th}>Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => {
              const target = targets.get(`${r.entity_type}|${r.entity_id}`);
              return (
                <tr key={r.id} className={t.tr}>
                  <td className={`${t.tdTitle} md:whitespace-nowrap`}>{formatIST(r.created_at)}</td>
                  <td data-label="Item" className={t.td}>
                    <span className="text-xs text-muted-foreground">{ENTITY_LABEL[r.entity_type]}</span>
                    <br />
                    {target ? (
                      <Link href={target.adminHref} className={t.rowLink}>
                        {target.title}
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">Deleted item</span>
                    )}
                  </td>
                  <td data-label="Note" className={`${t.td} max-w-md`}>{r.note}</td>
                  <td data-label="Actor" className={t.td}>{r.profiles?.display_name ?? "System"}</td>
                  <td data-label="Public" className={t.td}>{r.is_public ? "Yes" : <span className="text-muted-foreground">Hidden</span>}</td>
                  {isAdmin && (
                    <td className={t.tdActions}>
                      <Link href={`/admin/corrections/${r.id}`} className={t.rowLink} aria-label={`Edit correction from ${formatIST(r.created_at)}`}>
                        Edit
                      </Link>
                    </td>
                  )}
                </tr>
              );
            })}
            {rows.length === 0 && !error && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                  No corrections yet. They&apos;re added from the post editor when you update a live post with a correction note.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Pagination base="/admin/corrections" searchParams={sp} page={page} total={total} pageSize={PAGE_SIZE} />
    </div>
  );
}

export default function CorrectionsPage(props: PageProps<"/admin/corrections">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CorrectionsPageBody {...props} />
    </Suspense>
  );
}
