import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireAdminPage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/admin/db";
import { ENTITY_LABEL, loadTargets, type CorrectionEntity } from "@/lib/admin/corrections";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { EditorHeader } from "@/components/admin/editor/EditorHeader";
import { CorrectionForm } from "../CorrectionForm";

type Props = PageProps<"/admin/corrections/[id]">;

export const metadata: Metadata = { title: "Edit correction" };

async function EditCorrectionBody({ params }: Props) {
  await requireAdminPage();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const c = must(await supabase.from("corrections").select("id, entity_type, entity_id, note, is_public, created_at").eq("id", id).maybeSingle(), "the correction");
  if (!c) notFound();
  const target = (await loadTargets(supabase, [c])).get(`${c.entity_type}|${c.entity_id}`);
  return (
    <>
      <EditorHeader back={{ href: "/admin/corrections", label: "Corrections" }} title="Edit correction" createdAt={c.created_at} />
      <p className="text-sm text-muted-foreground">
        {ENTITY_LABEL[c.entity_type as CorrectionEntity]}:{" "}
        {target ? (
          <Link href={target.adminHref} className="font-medium text-foreground underline-offset-4 hover:underline">
            {target.title}
          </Link>
        ) : (
          "deleted item"
        )}
      </p>
      <CorrectionForm initial={{ id: c.id, note: c.note, is_public: c.is_public }} />
    </>
  );
}

export default function EditCorrectionPage(props: Props) {
  return (
    <div className="max-w-3xl space-y-6">
      <Suspense fallback={<PageSkeleton />}>
        <EditCorrectionBody {...props} />
      </Suspense>
    </div>
  );
}
