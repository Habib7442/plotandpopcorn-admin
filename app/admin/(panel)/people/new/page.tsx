import type { Metadata } from "next";
import { Suspense } from "react";
import { StaffGate } from "@/components/admin/StaffGate";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { EditorHeader } from "@/components/admin/editor/EditorHeader";
import { PersonForm } from "../PersonForm";

export const metadata: Metadata = { title: "New person" };

export default function NewPersonPage() {
  return (
    <div className="max-w-4xl space-y-6">
      <EditorHeader back={{ href: "/admin/people", label: "People" }} title="New person" />
      <Suspense fallback={<PageSkeleton withHeader={false} />}>
        <StaffGate>
          <PersonForm
            initial={{
              status: "draft",
              name: "",
              slug: "",
              also_known_as: "",
              short_bio_md: "",
              image: null,
              links: {},
              seo: { seo_title: "", meta_description: "", og_image: null, canonical_url: "", schema_type: "WebPage", noindex: false },
            }}
          />
        </StaffGate>
      </Suspense>
    </div>
  );
}
