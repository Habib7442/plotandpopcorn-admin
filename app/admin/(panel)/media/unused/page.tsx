import { Suspense } from "react";
import type { Metadata } from "next";
import { requireAdminPage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatBytes, formatIST } from "@/lib/format";
import * as t from "@/lib/admin/table";
import { PageHeader } from "@/components/admin/PageHeader";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { NoticeBanner } from "@/components/admin/StatusBanner";
import { MediaThumb } from "@/components/admin/MediaThumb";
import { RowAction } from "@/components/admin/RowAction";
import { removeOrphan } from "./actions";

export const metadata: Metadata = { title: "Unused Sanity images" };

type Orphan = { asset_id: string; url: string; original_filename: string | null; bytes: number | null; uploaded_at: string | null; found_at: string };

function size(assetId: string): { width: number; height: number } {
  const m = assetId.match(/-(\d+)x(\d+)-[a-z]+$/);
  return m ? { width: Number(m[1]), height: Number(m[2]) } : { width: 16, height: 9 };
}

// Admin PRD 11.5: images in Sanity with no media row. Nothing is deleted automatically.
async function UnusedImagesBody() {
  await requireAdminPage();
  const supabase = await createClient();
  const [{ data, error }, lastRun] = await Promise.all([
    supabase.from("sanity_orphans").select("*").is("removed_at", null).order("uploaded_at", { ascending: false, nullsFirst: false }).limit(500),
    supabase.from("audit_log").select("at, summary").eq("action", "media.orphan_check").order("at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const rows = (data ?? []) as Orphan[];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Unused Sanity images"
        description="Image files in Sanity that no media library row points to, usually left behind by a failed upload or delete. A weekly check (Monday, 03:30 IST) updates this list. Removing one deletes the file from Sanity for good."
      />
      <p className="text-xs text-muted-foreground" role="status">
        {lastRun.data ? `Last check ${formatIST(lastRun.data.at)}. ` : "The weekly check hasn't run yet. "}
        {rows.length} {rows.length === 1 ? "image" : "images"} listed.
      </p>
      {error && <NoticeBanner tone="error">Couldn&apos;t load the list. Reload the page.</NoticeBanner>}
      <div className={t.tableWrap}>
        <table className={t.table}>
          <thead className={t.thead}>
            <tr>
              <th scope="col" className={t.th}>Image</th>
              <th scope="col" className={t.th}>File</th>
              <th scope="col" className={t.th}>Size</th>
              <th scope="col" className={t.th}>Uploaded</th>
              <th scope="col" className={t.th}>Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => (
              <tr key={r.asset_id} className={t.tr}>
                <td className={t.tdTitle}>
                  <a href={r.url} target="_blank" rel="noopener noreferrer" className="block w-28">
                    <MediaThumb src={r.url} alt={`Unused image ${r.original_filename ?? r.asset_id}`} {...size(r.asset_id)} sizes="112px" className="rounded-md" />
                  </a>
                </td>
                <td data-label="File" className={`${t.td} break-all`}>
                  {r.original_filename ?? "—"}
                  <span className="block font-mono text-xs text-muted-foreground">{r.asset_id}</span>
                </td>
                <td data-label="Size" className={`${t.td} tabular-nums`}>{r.bytes ? formatBytes(r.bytes) : "—"}</td>
                <td data-label="Uploaded" className={`${t.td} md:whitespace-nowrap`}>{r.uploaded_at ? formatIST(r.uploaded_at) : "—"}</td>
                <td className={t.tdActions}>
                  <RowAction action={removeOrphan} hidden={{ asset_id: r.asset_id }} label="Remove" srLabel={r.original_filename ?? r.asset_id} pendingText="Removing…" variant="danger" />
                </td>
              </tr>
            ))}
            {rows.length === 0 && !error && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                  No unused images found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function UnusedImagesPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <UnusedImagesBody />
    </Suspense>
  );
}
