import type { Metadata } from "next";
import { Suspense } from "react";
import { StaffGate } from "@/components/admin/StaffGate";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { EditorHeader } from "@/components/admin/editor/EditorHeader";
import { RedirectForm } from "../RedirectForm";

export const metadata: Metadata = { title: "New redirect" };

export default function NewRedirectPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <EditorHeader back={{ href: "/admin/redirects", label: "Redirects" }} title="New redirect" />
      <Suspense fallback={<PageSkeleton withHeader={false} />}>
        <StaffGate admin>
          <RedirectForm initial={{ from_path: "", to_path: "", code: "301" }} />
        </StaffGate>
      </Suspense>
    </div>
  );
}
