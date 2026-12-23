import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { PageHeader } from "@/components/admin/PageHeader";
import { SourceForm } from "../SourceForm";

export const metadata: Metadata = { title: "New source" };

export default async function NewSourcePage() {
  await requireStaff();
  return (
    <div className="max-w-3xl space-y-6">
      <p className="text-sm">
        <Link href="/admin/sources" className="text-muted-foreground hover:text-foreground">
          ← Sources
        </Link>
      </p>
      <PageHeader title="New source" />
      <SourceForm initial={{ url: "", publisher: "", page_title: "", source_type: "", notes: "", archived_url: "" }} />
    </div>
  );
}
