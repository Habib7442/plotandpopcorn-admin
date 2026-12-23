import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { PageHeader } from "@/components/admin/PageHeader";
import { MediaUploadForm } from "../MediaForms";

export const metadata: Metadata = { title: "Upload image" };

export default async function NewMediaPage() {
  await requireStaff();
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
      <MediaUploadForm />
    </div>
  );
}
