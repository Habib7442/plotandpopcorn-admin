import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireAdminPage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/admin/db";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { EditorHeader } from "@/components/admin/editor/EditorHeader";
import { RedirectForm } from "../RedirectForm";
import { deleteRedirect } from "../actions";

type Props = PageProps<"/admin/redirects/[id]">;

export const metadata: Metadata = { title: "Edit redirect" };

async function EditRedirectBody({ params, searchParams }: Props) {
  await requireAdminPage();
  const { id } = await params;
  const sp = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const r = must(await supabase.from("redirects").select("*").eq("id", id).maybeSingle(), "the redirect");
  if (!r) notFound();
  return (
    <>
      <EditorHeader back={{ href: "/admin/redirects", label: "Redirects" }} title={`Edit redirect: ${r.from_path}`} createdAt={r.created_at} />
      <RedirectForm saved={sp.saved === "1"} initial={{ id: r.id, from_path: r.from_path, to_path: r.to_path ?? "", code: String(r.code) }} />
      <section aria-labelledby="danger-heading" className="space-y-3 rounded-xl border border-destructive/30 p-4 sm:p-6">
        <h2 id="danger-heading" className="text-base font-semibold text-destructive">
          Danger zone
        </h2>
        <ConfirmDialog
          triggerLabel="Delete"
          triggerTestId="delete-redirect"
          title="Delete this redirect?"
          confirmLabel="Confirm delete"
          confirmTestId="confirm-delete"
          action={deleteRedirect}
          hidden={{ id: r.id }}
        >
          <p>
            {r.from_path} → {r.to_path ?? "410 gone"}
          </p>
          <p>The old address will return 404 instead.</p>
        </ConfirmDialog>
      </section>
    </>
  );
}

export default function EditRedirectPage(props: Props) {
  return (
    <div className="max-w-3xl space-y-6">
      <Suspense fallback={<PageSkeleton />}>
        <EditRedirectBody {...props} />
      </Suspense>
    </div>
  );
}
