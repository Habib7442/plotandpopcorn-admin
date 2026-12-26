import type { Metadata } from "next";
import { Suspense } from "react";
import { StaffGate } from "@/components/admin/StaffGate";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { EditorHeader } from "@/components/admin/editor/EditorHeader";
import { MoodForm } from "../MoodForm";

export const metadata: Metadata = { title: "New mood" };

export default function NewMoodPage() {
  return (
    <div className="max-w-4xl space-y-6">
      <EditorHeader back={{ href: "/admin/moods", label: "Mood picks" }} title="New mood" />
      <Suspense fallback={<PageSkeleton withHeader={false} />}>
        <StaffGate>
          <MoodForm
            initial={{
              status: "draft",
              name: "",
              slug: "",
              tagline: "",
              sort_order: "",
              intro_md: "",
              seo: { seo_title: "", meta_description: "", og_image: null, canonical_url: "", schema_type: "ItemList", noindex: false },
            }}
          />
        </StaffGate>
      </Suspense>
    </div>
  );
}
