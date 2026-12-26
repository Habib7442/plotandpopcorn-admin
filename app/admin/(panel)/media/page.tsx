import { Suspense } from "react";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import type { Metadata } from "next";
import Link from "next/link";
import { Upload } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { likeTerm, pageFrom, param, rangeFor } from "@/lib/admin/list";
import { formatBytes, formatDate } from "@/lib/format";
import { MEDIA_ORIGINS, originLabel } from "@/lib/media";
import { PageHeader } from "@/components/admin/PageHeader";
import { FilterBar, FilterInput, FilterSelect } from "@/components/admin/FilterBar";
import { Pagination } from "@/components/admin/Pagination";
import { NoticeBanner } from "@/components/admin/StatusBanner";
import { MediaThumb } from "@/components/admin/MediaThumb";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Media" };

const MEDIA_PAGE_SIZE = 24;

type Row = {
  id: string;
  sanity_url: string;
  file_name: string;
  alt_text: string;
  origin: string;
  width: number;
  height: number;
  bytes: number;
  used_by: number;
  uploaded_by_name: string | null;
  created_at: string;
};

// PRD 8.16 Media library
async function MediaPageBody({ searchParams }: PageProps<"/admin/media">) {
  const me = await requireStaff();
  const sp = await searchParams;
  const q = param(sp, "q");
  const origin = param(sp, "origin");
  const unused = param(sp, "unused");
  const page = pageFrom(sp);

  const supabase = await createClient();
  let query = supabase
    .from("media_library")
    .select("id, sanity_url, file_name, alt_text, origin, width, height, bytes, used_by, uploaded_by_name, created_at", { count: "exact" });
  if (q) {
    const term = likeTerm(q);
    query = query.or(`alt_text.ilike."%${term}%",file_name.ilike."%${term}%",credit.ilike."%${term}%"`);
  }
  if (MEDIA_ORIGINS.some((o) => o.value === origin)) query = query.eq("origin", origin);
  if (unused === "1") query = query.eq("used_by", 0);
  if (unused === "0") query = query.gt("used_by", 0);

  const [from, to] = rangeFor(page, MEDIA_PAGE_SIZE);
  const { data, count, error } = await query.order("created_at", { ascending: false }).range(from, to);
  const rows = (data ?? []) as Row[];
  const total = count ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Media"
        description="Image files are stored in Sanity; alt text, origin, credit and licence live here."
        actions={
          <>
            {me.role === "admin" && (
              <Button asChild variant="outline" className="h-9 px-4">
                <Link href="/admin/media/unused">Unused Sanity images</Link>
              </Button>
            )}
            <Button asChild className="h-9 px-4">
              <Link href="/admin/media/new" data-testid="upload-new-media">
                <Upload className="size-4" aria-hidden="true" />
                Upload image
              </Link>
            </Button>
          </>
        }
      />

      {param(sp, "deleted") === "1" && <NoticeBanner tone="success">Image deleted.</NoticeBanner>}

      <FilterBar action="/admin/media" hasFilters={Boolean(q || origin || unused)}>
        <FilterInput label="Search" name="q" defaultValue={q} placeholder="Alt text, file name or credit" />
        <FilterSelect label="Origin" name="origin" defaultValue={origin} options={MEDIA_ORIGINS.map((o) => ({ value: o.value, label: o.label }))} />
        <FilterSelect label="Usage" name="unused" defaultValue={unused} options={[{ value: "1", label: "Unused" }, { value: "0", label: "In use" }]} />
      </FilterBar>

      {error && <NoticeBanner tone="error">Couldn&apos;t load media. Reload the page.</NoticeBanner>}

      <p className="text-xs text-muted-foreground" role="status">
        {total} {total === 1 ? "image" : "images"}
      </p>

      {rows.length === 0 && !error ? (
        <p className="rounded-xl border border-dashed px-6 py-12 text-center text-sm text-muted-foreground">No images match these filters.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {rows.map((m) => (
            <li key={m.id} className="flex flex-col overflow-hidden rounded-xl border">
              <div className="flex aspect-video items-center justify-center bg-muted">
                <MediaThumb
                  src={m.sanity_url}
                  alt={m.alt_text}
                  width={m.width}
                  height={m.height}
                  sizes="(min-width: 1280px) 25vw, (min-width: 640px) 50vw, 100vw"
                  className="size-full object-contain"
                />
              </div>
              <div className="flex flex-1 flex-col gap-1.5 p-3.5 text-sm">
                <p className="line-clamp-2 font-medium">{m.alt_text}</p>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                  <dt>File</dt>
                  <dd className="truncate">{m.file_name}</dd>
                  <dt>Origin</dt>
                  <dd>{originLabel(m.origin)}</dd>
                  <dt>Size</dt>
                  <dd>
                    {m.width} × {m.height} · {formatBytes(m.bytes)}
                  </dd>
                  <dt>Used by</dt>
                  <dd>{m.used_by}</dd>
                  <dt>Uploaded</dt>
                  <dd>
                    {formatDate(m.created_at)}
                    {m.uploaded_by_name && ` by ${m.uploaded_by_name}`}
                  </dd>
                </dl>
                <Link
                  href={`/admin/media/${m.id}`}
                  className="mt-auto pt-2 font-medium underline-offset-4 hover:underline"
                  aria-label={`Edit image: ${m.alt_text}`}
                >
                  Edit
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Pagination base="/admin/media" searchParams={sp} page={page} total={total} pageSize={MEDIA_PAGE_SIZE} />
    </div>
  );
}

// Static frame first; the session and database reads stream in inside
// <Suspense> (Next 16 instant navigations: no uncached data outside a boundary).
export default function MediaPage(props: PageProps<"/admin/media">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MediaPageBody {...props} />
    </Suspense>
  );
}
