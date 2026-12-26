import type { Metadata } from "next";
import { Suspense } from "react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { EditorHeader } from "@/components/admin/editor/EditorHeader";
import { OttForm } from "../OttForm";

export const metadata: Metadata = { title: "New OTT release" };

async function NewOttBody() {
  await requireStaff();
  const supabase = await createClient();
  const { data } = await supabase.from("platforms").select("id, name").eq("is_active", true).order("sort_order").order("name");
  return (
    <OttForm
      platforms={(data ?? []) as { id: string; name: string }[]}
      initial={{ movie: null, platform_id: "", release_date: "", date_precision: "day", release_type: "film_premiere", season_number: "", languages: [], confirmed: false, source: null, note: "", is_live: false }}
    />
  );
}

export default function NewOttPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <EditorHeader back={{ href: "/admin/ott", label: "OTT releases" }} title="New OTT release" />
      <Suspense fallback={<PageSkeleton withHeader={false} />}>
        <NewOttBody />
      </Suspense>
    </div>
  );
}
