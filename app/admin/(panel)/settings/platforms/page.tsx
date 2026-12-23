import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { requireAdminPage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { param } from "@/lib/admin/list";
import * as t from "@/lib/admin/table";
import { PageHeader } from "@/components/admin/PageHeader";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { NoticeBanner } from "@/components/admin/StatusBanner";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Platforms" };

type Row = { id: string; name: string; slug: string; website_domain: string | null; sort_order: number; is_active: boolean; logo_media_id: string | null };

async function PlatformsBody({ searchParams }: PageProps<"/admin/settings/platforms">) {
  await requireAdminPage();
  const sp = await searchParams;
  const supabase = await createClient();
  const { data, error } = await supabase.from("platforms").select("id, name, slug, website_domain, sort_order, is_active, logo_media_id").order("sort_order").order("name");
  const rows = (data ?? []) as Row[];
  return (
    <div className="space-y-6">
      <PageHeader
        title="Platforms"
        description="Streaming and rental platforms for Where to watch."
        actions={
          <Button asChild className="h-9 px-4">
            <Link href="/admin/settings/platforms/new" data-testid="new-platform">
              <Plus className="size-4" aria-hidden="true" />
              New platform
            </Link>
          </Button>
        }
      />
      {param(sp, "deleted") === "1" && <NoticeBanner tone="success">Platform deleted.</NoticeBanner>}
      {error && <NoticeBanner tone="error">Couldn&apos;t load platforms. Reload the page.</NoticeBanner>}
      <div className={t.tableWrap}>
        <table className={t.table}>
          <thead className={t.thead}>
            <tr>
              <th scope="col" className={t.th}>Name</th>
              <th scope="col" className={t.th}>Slug</th>
              <th scope="col" className={t.th}>Website domain</th>
              <th scope="col" className={t.th}>Logo</th>
              <th scope="col" className={t.th}>Sort order</th>
              <th scope="col" className={t.th}>Active</th>
              <th scope="col" className={t.th}>Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((p) => (
              <tr key={p.id} className={t.tr}>
                <td className={`${t.tdTitle} font-medium`}>{p.name}</td>
                <td data-label="Slug" className={`${t.td} font-mono text-xs`}>{p.slug}</td>
                <td data-label="Website domain" className={t.td}>{p.website_domain ?? <span className="text-muted-foreground">—</span>}</td>
                <td data-label="Logo" className={t.td}>{p.logo_media_id ? "Yes" : "No"}</td>
                <td data-label="Sort order" className={`${t.td} tabular-nums`}>{p.sort_order}</td>
                <td data-label="Active" className={t.td}>{p.is_active ? "Yes" : "No"}</td>
                <td className={t.tdActions}>
                  <Link href={`/admin/settings/platforms/${p.id}`} className={t.rowLink} aria-label={`Edit platform: ${p.name}`}>
                    Edit
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function PlatformsPage(props: PageProps<"/admin/settings/platforms">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PlatformsBody {...props} />
    </Suspense>
  );
}
