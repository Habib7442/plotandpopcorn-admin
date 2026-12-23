import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireAdminPage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/admin/db";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { EditorHeader } from "@/components/admin/editor/EditorHeader";
import { CategoryForm } from "../../SettingsForms";
import { deleteCategory } from "../../actions";

type Props = PageProps<"/admin/settings/categories/[id]">;

async function load(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const supabase = await createClient();
  return must(await supabase.from("categories").select("*, posts(count)").eq("id", id).maybeSingle(), "the category");
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await load((await params).id);
  return { title: c ? `Edit category: ${c.name}` : "Category not found" };
}

async function EditCategoryBody({ params, searchParams }: Props) {
  await requireAdminPage();
  const { id } = await params;
  const sp = await searchParams;
  const c = await load(id);
  if (!c) notFound();
  const posts = (c.posts as { count: number }[])[0]?.count ?? 0;
  return (
    <>
      <EditorHeader back={{ href: "/admin/settings/categories", label: "Categories" }} title={`Edit category: ${c.name}`} />
      <CategoryForm
        justSaved={sp.saved === "1"}
        initial={{ id: c.id, name: c.name, slug: c.slug, description: c.description ?? "", requires_movie: c.requires_movie, min_words: String(c.min_words), sort_order: String(c.sort_order) }}
      />
      <section aria-labelledby="danger-heading" className="space-y-3 rounded-xl border border-destructive/30 p-4 sm:p-6">
        <h2 id="danger-heading" className="text-base font-semibold text-destructive">
          Danger zone
        </h2>
        {posts > 0 ? (
          <p className="text-sm text-muted-foreground">{posts} post(s) use this category, so it can&apos;t be deleted.</p>
        ) : (
          <ConfirmDialog triggerLabel="Delete" triggerTestId="delete-category" title="Delete this category?" confirmLabel="Confirm delete" confirmTestId="confirm-delete" action={deleteCategory} hidden={{ id: c.id }}>
            <p>{c.name}</p>
          </ConfirmDialog>
        )}
      </section>
    </>
  );
}

export default function EditCategoryPage(props: Props) {
  return (
    <div className="max-w-3xl space-y-6">
      <Suspense fallback={<PageSkeleton />}>
        <EditCategoryBody {...props} />
      </Suspense>
    </div>
  );
}
