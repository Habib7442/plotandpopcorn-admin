import type { Metadata } from "next";
import { Suspense } from "react";
import { StaffGate } from "@/components/admin/StaffGate";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { EditorHeader } from "@/components/admin/editor/EditorHeader";
import { PlatformForm } from "../../SettingsForms";

export const metadata: Metadata = { title: "New platform" };

export default function NewPlatformPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <EditorHeader back={{ href: "/admin/settings/platforms", label: "Platforms" }} title="New platform" />
      <Suspense fallback={<PageSkeleton withHeader={false} />}>
        <StaffGate admin>
          <PlatformForm initial={{ name: "", slug: "", website_domain: "", logo: null, sort_order: "0", is_active: true }} />
        </StaffGate>
      </Suspense>
    </div>
  );
}
