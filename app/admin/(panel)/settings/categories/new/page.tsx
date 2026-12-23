import type { Metadata } from "next";
import { Suspense } from "react";
import { StaffGate } from "@/components/admin/StaffGate";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { EditorHeader } from "@/components/admin/editor/EditorHeader";
import { CategoryForm } from "../../SettingsForms";

export const metadata: Metadata = { title: "New category" };

export default function NewCategoryPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <EditorHeader back={{ href: "/admin/settings/categories", label: "Categories" }} title="New category" />
      <Suspense fallback={<PageSkeleton withHeader={false} />}>
        <StaffGate admin>
          <CategoryForm initial={{ name: "", slug: "", description: "", requires_movie: false, min_words: "250", sort_order: "0" }} />
        </StaffGate>
      </Suspense>
    </div>
  );
}
