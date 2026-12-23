import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireAdminPage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/admin/db";
import { MEDIA_COLUMNS, mediaItem } from "@/lib/admin/picker-items";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { EditorHeader } from "@/components/admin/editor/EditorHeader";
import { PlatformForm } from "../../SettingsForms";
import { deletePlatform } from "../../actions";

type Props = PageProps<"/admin/settings/platforms/[id]">;

async function load(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const supabase = await createClient();
  return must(await supabase.from("platforms").select(`*, logo:media!platforms_logo_fk(${MEDIA_COLUMNS}), availability(count)`).eq("id", id).maybeSingle(), "the platform");
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await load((await params).id);
  return { title: p ? `Edit platform: ${p.name}` : "Platform not found" };
}

async function EditPlatformBody({ params, searchParams }: Props) {
  await requireAdminPage();
  const { id } = await params;
  const sp = await searchParams;
  const p = await load(id);
  if (!p) notFound();
  const used = (p.availability as { count: number }[])[0]?.count ?? 0;
  return (
    <>
      <EditorHeader back={{ href: "/admin/settings/platforms", label: "Platforms" }} title={`Edit platform: ${p.name}`} />
      <PlatformForm
        justSaved={sp.saved === "1"}
        initial={{ id: p.id, name: p.name, slug: p.slug, website_domain: p.website_domain ?? "", logo: mediaItem(p.logo), sort_order: String(p.sort_order), is_active: p.is_active }}
      />
      <section aria-labelledby="danger-heading" className="space-y-3 rounded-xl border border-destructive/30 p-4 sm:p-6">
        <h2 id="danger-heading" className="text-base font-semibold text-destructive">
          Danger zone
        </h2>
        {used > 0 ? (
          <p className="text-sm text-muted-foreground">{used} where-to-watch row(s) use this platform. Untick Active instead of deleting it.</p>
        ) : (
          <ConfirmDialog triggerLabel="Delete" triggerTestId="delete-platform" title="Delete this platform?" confirmLabel="Confirm delete" confirmTestId="confirm-delete" action={deletePlatform} hidden={{ id: p.id }}>
            <p>{p.name}</p>
          </ConfirmDialog>
        )}
      </section>
    </>
  );
}

export default function EditPlatformPage(props: Props) {
  return (
    <div className="max-w-3xl space-y-6">
      <Suspense fallback={<PageSkeleton />}>
        <EditPlatformBody {...props} />
      </Suspense>
    </div>
  );
}
