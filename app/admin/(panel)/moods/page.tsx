import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { param } from "@/lib/admin/list";
import { publicPath, siteOrigin } from "@/lib/admin/editor";
import * as t from "@/lib/admin/table";
import { PageHeader } from "@/components/admin/PageHeader";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { NoticeBanner } from "@/components/admin/StatusBanner";
import { StatusBadge } from "@/components/admin/editor/EditorBits";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Mood picks" };

type Row = { id: string; name: string; slug: string; status: string; sort_order: number; tagline: string | null };

// PRD 8.12 Mood picks list
async function MoodsPageBody({ searchParams }: PageProps<"/admin/moods">) {
  await requireStaff();
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data, error }, items, origin] = await Promise.all([
    supabase.from("moods").select("id, name, slug, status, sort_order, tagline").order("sort_order").order("name"),
    supabase.from("mood_items").select("mood_id, is_live").limit(10000),
    siteOrigin(supabase),
  ]);
  const rows = (data ?? []) as Row[];
  const counts = new Map<string, { live: number; total: number }>();
  for (const i of (items.data ?? []) as { mood_id: string; is_live: boolean }[]) {
    const c = counts.get(i.mood_id) ?? { live: 0, total: 0 };
    c.total++;
    if (i.is_live) c.live++;
    counts.set(i.mood_id, c);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Mood picks"
        description="“What to watch tonight” lists. A mood page publishes once it has at least 5 live picks."
        actions={
          <Button asChild className="h-9 px-4">
            <Link href="/admin/moods/new" data-testid="new-mood">
              <Plus className="size-4" aria-hidden="true" />
              New mood
            </Link>
          </Button>
        }
      />
      {param(sp, "deleted") === "1" && <NoticeBanner tone="success">Mood deleted.</NoticeBanner>}
      {error && <NoticeBanner tone="error">Couldn&apos;t load moods. Reload the page.</NoticeBanner>}

      <div className={t.tableWrap}>
        <table className={t.table}>
          <thead className={t.thead}>
            <tr>
              <th scope="col" className={t.th}>Mood name</th>
              <th scope="col" className={t.th}>Slug</th>
              <th scope="col" className={t.th}>Picks (live / total)</th>
              <th scope="col" className={t.th}>Status</th>
              <th scope="col" className={t.th}>Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((m) => {
              const c = counts.get(m.id) ?? { live: 0, total: 0 };
              return (
                <tr key={m.id} className={t.tr}>
                  <td className={`${t.tdTitle} font-medium`}>
                    <Link href={`/admin/moods/${m.id}`} className="underline-offset-4 hover:underline">
                      {m.name}
                    </Link>
                    {m.tagline && <span className="block text-xs font-normal text-muted-foreground">{m.tagline}</span>}
                  </td>
                  <td data-label="Slug" className={`${t.td} font-mono text-xs`}>{m.slug}</td>
                  <td data-label="Picks" className={`${t.td} tabular-nums`}>
                    {c.live} / {c.total}
                    {m.status !== "published" && c.live < 5 && <span className="ml-1.5 text-xs text-muted-foreground">({5 - c.live} more to publish)</span>}
                  </td>
                  <td data-label="Status" className={t.td}>
                    <StatusBadge status={m.status} />
                  </td>
                  <td className={t.tdActions}>
                    <span className="flex flex-wrap gap-x-3 gap-y-1">
                      <Link href={`/admin/moods/${m.id}`} className={t.rowLink} aria-label={`Edit mood: ${m.name}`}>
                        Edit
                      </Link>
                      {m.status === "published" && (
                        <a href={`${origin}${publicPath("moods", m.slug)}`} target="_blank" rel="noopener noreferrer" className={t.rowLink} aria-label={`View live: ${m.name}`}>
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
                <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">No moods yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function MoodsPage(props: PageProps<"/admin/moods">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MoodsPageBody {...props} />
    </Suspense>
  );
}
