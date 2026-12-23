import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { pageFrom, param, rangeFor } from "@/lib/admin/list";
import { diffRows, ENTITY_LABEL, entityHref } from "@/lib/admin/audit";
import { formatIST, isIsoDate } from "@/lib/format";
import * as t from "@/lib/admin/table";
import { PageHeader } from "@/components/admin/PageHeader";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { FilterBar, FilterInput, FilterSelect } from "@/components/admin/FilterBar";
import { Pagination } from "@/components/admin/Pagination";
import { NoticeBanner } from "@/components/admin/StatusBanner";

export const metadata: Metadata = { title: "Audit log" };

const SIZE = 50;

type Row = {
  id: number;
  at: string;
  actor_id: string | null;
  actor_kind: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary: string | null;
  diff: Record<string, unknown> | null;
};

// PRD 8.20 Audit log: read-only for everyone.
async function AuditPageBody({ searchParams }: PageProps<"/admin/audit">) {
  await requireStaff();
  const sp = await searchParams;
  const actor = param(sp, "actor");
  const action = param(sp, "action");
  const entityType = param(sp, "entity_type");
  const entityId = param(sp, "entity_id");
  const from = param(sp, "from");
  const to = param(sp, "to");
  const page = pageFrom(sp);

  const supabase = await createClient();
  const { data: profiles } = await supabase.from("profiles").select("id, display_name, role").order("display_name");
  const people = new Map((profiles ?? []).map((p) => [p.id as string, p as { id: string; display_name: string; role: string }]));

  let query = supabase.from("audit_log").select("id, at, actor_id, actor_kind, action, entity_type, entity_id, summary, diff", { count: "exact" });
  if (actor === "system") query = query.eq("actor_kind", "system");
  else if (z.uuid().safeParse(actor).success) query = query.eq("actor_id", actor);
  if (action && /^[a-z_.]{1,60}$/.test(action)) query = query.eq("action", action);
  if (entityType && /^[a-z_]{1,40}$/.test(entityType)) query = query.eq("entity_type", entityType);
  if (z.uuid().safeParse(entityId).success) query = query.eq("entity_id", entityId);
  if (isIsoDate(from)) query = query.gte("at", `${from}T00:00:00+05:30`);
  if (isIsoDate(to)) query = query.lte("at", `${to}T23:59:59.999+05:30`);
  const [rFrom, rTo] = rangeFor(page, SIZE);
  const { data, count, error } = await query.order("at", { ascending: false }).range(rFrom, rTo);
  const rows = (data ?? []) as Row[];
  const total = count ?? 0;

  const actorName = (r: Row) => {
    if (r.actor_kind === "system") return "System";
    if (r.actor_kind === "api_key") return "API key";
    const p = r.actor_id ? people.get(r.actor_id) : null;
    return p ? `${p.display_name} (${p.role})` : "Unknown user";
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Audit log" description="Every change to content, media, sources and settings. Read-only; nothing here can be edited or deleted." />

      <FilterBar action="/admin/audit" hasFilters={Boolean(actor || action || entityType || entityId || from || to)}>
        <FilterSelect
          label="Actor"
          name="actor"
          defaultValue={actor}
          options={[{ value: "system", label: "System" }, ...(profiles ?? []).map((p) => ({ value: p.id as string, label: p.display_name as string }))]}
        />
        <FilterInput label="Action" name="action" defaultValue={action} placeholder="update, publish, publish_failed…" />
        <FilterSelect label="Item type" name="entity_type" defaultValue={entityType} options={Object.entries(ENTITY_LABEL).map(([value, label]) => ({ value, label }))} />
        <FilterInput label="Item id" name="entity_id" defaultValue={entityId} placeholder="UUID" />
        <FilterInput label="From" name="from" defaultValue={from} placeholder="YYYY-MM-DD" />
        <FilterInput label="To" name="to" defaultValue={to} placeholder="YYYY-MM-DD" />
      </FilterBar>

      {error && <NoticeBanner tone="error">Couldn&apos;t load the audit log. Reload the page.</NoticeBanner>}
      <p className="text-xs text-muted-foreground" role="status">
        {total} {total === 1 ? "event" : "events"}
        {total > SIZE && ` · page ${page} of ${Math.ceil(total / SIZE)}`}
      </p>

      <div className={t.tableWrap}>
        <table className={t.table}>
          <thead className={t.thead}>
            <tr>
              <th scope="col" className={t.th}>Time (IST)</th>
              <th scope="col" className={t.th}>Actor</th>
              <th scope="col" className={t.th}>Action</th>
              <th scope="col" className={t.th}>Item type</th>
              <th scope="col" className={t.th}>Item</th>
              <th scope="col" className={t.th}>Summary and changes</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => {
              const href = entityHref(r.entity_type, r.entity_id, r.diff, r.action);
              const changes = diffRows(r.diff);
              return (
                <tr key={r.id} className={`${t.tr} align-top`}>
                  <td className={`${t.tdTitle} md:whitespace-nowrap`}>{formatIST(r.at)}</td>
                  <td data-label="Actor" className={t.td}>{actorName(r)}</td>
                  <td data-label="Action" className={`${t.td} font-mono text-xs`}>{r.action}</td>
                  <td data-label="Item type" className={t.td}>{ENTITY_LABEL[r.entity_type] ?? r.entity_type}</td>
                  <td data-label="Item" className={t.td}>
                    {href ? (
                      <Link href={href} className={t.rowLink}>
                        Open
                      </Link>
                    ) : (
                      <span className="font-mono text-xs text-muted-foreground">{r.entity_id ? r.entity_id.slice(0, 8) : "—"}</span>
                    )}
                  </td>
                  <td data-label="Summary" className={`${t.td} max-w-md`}>
                    {r.summary && <p className="break-words">{r.summary}</p>}
                    {changes.length > 0 && (
                      <details className="text-sm">
                        <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
                          {changes.length} field{changes.length === 1 ? "" : "s"}: {changes.slice(0, 3).map((c) => c.field).join(", ")}
                          {changes.length > 3 ? "…" : ""}
                        </summary>
                        <dl className="mt-2 space-y-1.5 rounded-md bg-muted/50 p-2.5 text-xs">
                          {changes.map((c) => (
                            <div key={c.field}>
                              <dt className="font-mono font-medium">{c.field}</dt>
                              <dd className="break-words">
                                {c.old && <span className="text-destructive line-through">{c.old}</span>}
                                {c.old && c.new && <span aria-hidden="true"> → </span>}
                                {c.old && c.new && <span className="sr-only"> changed to </span>}
                                {c.new && <span>{c.new}</span>}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </details>
                    )}
                    {!r.summary && changes.length === 0 && <span className="text-muted-foreground">—</span>}
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && !error && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                  No events match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Pagination base="/admin/audit" searchParams={sp} page={page} total={total} pageSize={SIZE} />
    </div>
  );
}

export default function AuditPage(props: PageProps<"/admin/audit">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AuditPageBody {...props} />
    </Suspense>
  );
}
