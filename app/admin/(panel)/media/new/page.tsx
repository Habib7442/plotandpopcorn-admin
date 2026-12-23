import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { StaffGate } from "@/components/admin/StaffGate";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { PageHeader } from "@/components/admin/PageHeader";
import { MediaUploadForm } from "../MediaForms";

export const metadata: Metadata = { title: "Upload image" };

export default function NewMediaPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <p className="text-sm">
        <Link href="/admin/media" className="text-muted-foreground hover:text-foreground">
          ← Media
        </Link>
      </p>
      <PageHeader
        title="Upload image"
        description="Only covers we make, licensed images, studio press kits or images an official social post allows. No screenshots or images found online."
      />
      <Suspense fallback={<PageSkeleton withHeader={false} />}>
        <StaffGate>
          <MediaUploadForm />
        </StaffGate>
      </Suspense>
    </div>
  );
}
