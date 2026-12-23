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

export const metadata: Metadata = { title: "Categories" };

type Row = { id: string; name: string; slug: string; requires_movie: boolean; min_words: number; sort_order: number; posts: { count: number }[] };

async function CategoriesBody({ searchParams }: PageProps<"/admin/settings/categories">) {
  await requireAdminPage();
  const sp = await searchParams;
  const supabase = await createClient();
  const { data, error } = await supabase.from("categories").select("id, name, slug, requires_movie, min_words, sort_order, posts(count)").order("sort_order").order("name");
  const rows = (data ?? []) as unknown as Row[];
  return (
    <div className="space-y-6">
      <PageHeader
        title="Categories"
        description="Post categories, with the words needed to publish and whether a linked movie is required."
        actions={
          <Button asChild className="h-9 px-4">
            <Link href="/admin/settings/categories/new" data-testid="new-category">
              <Plus className="size-4" aria-hidden="true" />
              New category
            </Link>
          </Button>
        }
      />
      {param(sp, "deleted") === "1" && <NoticeBanner tone="success">Category deleted.</NoticeBanner>}
      {error && <NoticeBanner tone="error">Couldn&apos;t load categories. Reload the page.</NoticeBanner>}
      <div className={t.tableWrap}>
        <table className={t.table}>
          <thead className={t.thead}>
            <tr>
              <th scope="col" className={t.th}>Name</th>
              <th scope="col" className={t.th}>Slug</th>
              <th scope="col" className={t.th}>Needs a movie</th>
              <th scope="col" className={t.th}>Minimum words</th>
              <th scope="col" className={t.th}>Sort order</th>
              <th scope="col" className={t.th}>Posts</th>
              <th scope="col" className={t.th}>Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((c) => (
              <tr key={c.id} className={t.tr}>
                <td className={`${t.tdTitle} font-medium`}>{c.name}</td>
                <td data-label="Slug" className={`${t.td} font-mono text-xs`}>{c.slug}</td>
                <td data-label="Needs a movie" className={t.td}>{c.requires_movie ? "Yes" : "No"}</td>
                <td data-label="Minimum words" className={`${t.td} tabular-nums`}>{c.min_words}</td>
                <td data-label="Sort order" className={`${t.td} tabular-nums`}>{c.sort_order}</td>
                <td data-label="Posts" className={`${t.td} tabular-nums`}>{c.posts[0]?.count ?? 0}</td>
                <td className={t.tdActions}>
                  <Link href={`/admin/settings/categories/${c.id}`} className={t.rowLink} aria-label={`Edit category: ${c.name}`}>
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

export default function CategoriesPage(props: PageProps<"/admin/settings/categories">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CategoriesBody {...props} />
    </Suspense>
  );
}
