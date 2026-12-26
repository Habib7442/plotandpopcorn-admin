import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/admin/db";
import { siteOrigin } from "@/lib/admin/editor";
import { MEDIA_COLUMNS, mediaItem } from "@/lib/admin/picker-items";
import { param } from "@/lib/admin/list";
import { isoToIst, todayIST } from "@/lib/format";
import * as t from "@/lib/admin/table";
import { PRECISIONS } from "@/lib/movies";
import { dayLabel, labelOf, monthLabel, monthRange, shiftMonth, sitePaths } from "@/lib/admin/release";
import { PageHeader } from "@/components/admin/PageHeader";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { Section, StatusBadge } from "@/components/admin/editor/EditorBits";
import { EditionForm } from "@/components/admin/EditionForm";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Release calendar" };

type Entry = {
  key: string;
  date: string | null;
  precision: string;
  title: string;
  where: string;
  confirmed: string;
  status: string;
  href: string;
  kind: "theatre" | "ott";
};

// PRD 8.11: theatrical and OTT dates for a month, edited where they live.
async function ReleasesBody({ searchParams }: PageProps<"/admin/releases">) {
  await requireStaff();
  const sp = await searchParams;
  const current = todayIST().slice(0, 7);
  const month = monthRange(param(sp, "month")) ? param(sp, "month") : current;
  const { start, end } = monthRange(month)!;
  const supabase = await createClient();

  const [moviesRes, ottRes, edRes, origin] = await Promise.all([
    supabase.from("movies").select("id, title, year, release_date_india, release_date_precision, release_status, status").gte("release_date_india", start).lte("release_date_india", end).order("release_date_india").limit(500),
    supabase.from("ott_releases").select("id, release_date, date_precision, confirmed, is_live, movies(title, year), platforms(name)").gte("release_date", start).lte("release_date", end).order("release_date").limit(500),
    supabase
      .from("editions")
      .select(`id, title, intro_md, status, publish_at, updated_at, seo_title, meta_description, canonical_url, schema_type, noindex, og:media!editions_og_image_id_fkey(${MEDIA_COLUMNS})`)
      .eq("edition_type", "releases_month")
      .eq("period_start", start)
      .maybeSingle(),
    siteOrigin(supabase),
  ]);
  const movies = (must(moviesRes, "theatrical dates") ?? []) as { id: string; title: string; year: number; release_date_india: string; release_date_precision: string; release_status: string; status: string }[];
  const otts = (must(ottRes, "OTT dates") ?? []) as unknown as { id: string; release_date: string; date_precision: string; confirmed: boolean; is_live: boolean; movies: { title: string; year: number } | null; platforms: { name: string } | null }[];
  const ed = must(edRes, "the month edition") as unknown as {
    id: string; title: string; intro_md: string | null; status: string; publish_at: string | null; updated_at: string;
    seo_title: string | null; meta_description: string | null; canonical_url: string | null; schema_type: string; noindex: boolean; og: Parameters<typeof mediaItem>[0];
  } | null;

  const entries: Entry[] = [
    ...movies.map((m) => ({
      key: `m-${m.id}`,
      date: m.release_date_india,
      precision: m.release_date_precision,
      title: `${m.title} (${m.year})`,
      where: "Theatres",
      confirmed: m.release_date_precision === "day" ? "Exact date" : "Not exact",
      status: m.status,
      href: `/admin/movies/${m.id}`,
      kind: "theatre" as const,
    })),
    ...otts.map((o) => ({
      key: `o-${o.id}`,
      date: o.release_date,
      precision: o.date_precision,
      title: o.movies ? `${o.movies.title} (${o.movies.year})` : "Untitled",
      where: o.platforms?.name ?? "OTT",
      confirmed: o.confirmed ? "Confirmed" : "Expected",
      status: o.is_live ? "published" : "draft",
      href: `/admin/ott/${o.id}`,
      kind: "ott" as const,
    })),
  ].sort((a, b) => (a.precision === "day" ? 0 : 1) - (b.precision === "day" ? 0 : 1) || (a.date ?? "").localeCompare(b.date ?? "") || a.title.localeCompare(b.title));
  const scheduledAt = ed?.publish_at ? isoToIst(ed.publish_at) : null;

  return (
    <div className="space-y-6">
      <PageHeader title="Release calendar" description="Theatrical and OTT dates for a month, from the movie and OTT records. Edit a date where it lives." />
      <nav aria-label="Months" className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" className="h-8 px-3">
          <Link href={`/admin/releases?month=${shiftMonth(month, -1)}`}>Previous month</Link>
        </Button>
        <Button asChild variant={month === current ? "default" : "outline"} className="h-8 px-3">
          <Link href="/admin/releases" aria-current={month === current ? "page" : undefined}>This month</Link>
        </Button>
        <Button asChild variant="outline" className="h-8 px-3">
          <Link href={`/admin/releases?month=${shiftMonth(month, 1)}`}>Next month</Link>
        </Button>
        <h2 className="ml-1 text-base font-semibold">{monthLabel(month)}</h2>
      </nav>

      <p className="text-xs text-muted-foreground" role="status">
        {movies.length} theatrical, {otts.length} OTT
      </p>
      <div className={t.tableWrap}>
        <table className={t.table}>
          <thead className={t.thead}>
            <tr>
              <th scope="col" className={t.th}>Date</th>
              <th scope="col" className={t.th}>Title</th>
              <th scope="col" className={t.th}>Theatre or platform</th>
              <th scope="col" className={t.th}>Precision</th>
              <th scope="col" className={t.th}>Confirmed</th>
              <th scope="col" className={t.th}>Page status</th>
              <th scope="col" className={t.th}>Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {entries.map((e) => (
              <tr key={e.key} className={t.tr}>
                <td className={`${t.tdTitle} whitespace-nowrap`}>{e.date && e.precision === "day" ? dayLabel(e.date) : `${monthLabel(month)} (date not set)`}</td>
                <td data-label="Title" className={`${t.td} font-medium`}>{e.title}</td>
                <td data-label="Theatre or platform" className={t.td}>{e.where}</td>
                <td data-label="Precision" className={t.td}>{labelOf(PRECISIONS, e.precision)}</td>
                <td data-label="Confirmed" className={t.td}>{e.confirmed === "Expected" ? <span className="text-warning">Expected</span> : e.confirmed}</td>
                <td data-label="Page status" className={t.td}><StatusBadge status={e.status} /></td>
                <td className={t.tdActions}>
                  <Link href={e.href} className={t.rowLink}>
                    Edit<span className="sr-only"> {e.title} ({e.where})</span>
                  </Link>
                </td>
              </tr>
            ))}
            {entries.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">No dates in {monthLabel(month)} yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Section
        id="edition"
        title={`Month edition: ${monthLabel(month)}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status={ed?.status ?? "draft"} />
            {ed?.status === "published" && (
              <a href={`${origin}${sitePaths.releasesMonth(month)}`} target="_blank" rel="noopener noreferrer" className="font-medium text-foreground underline underline-offset-4">
                {origin}
                {sitePaths.releasesMonth(month)}
              </a>
            )}
            {ed?.status === "scheduled" && scheduledAt && <span>Goes live {scheduledAt.date} at {scheduledAt.time} IST</span>}
            <span>Controls the public {sitePaths.releasesMonth(month)} page.</span>
          </span>
        }
      >
        <EditionForm
          key={month}
          editionType="releases_month"
          periodStart={start}
          status={ed?.status ?? null}
          initial={{
            title: ed?.title ?? `New releases in ${monthLabel(month)}: theatres and OTT`,
            intro_md: ed?.intro_md ?? "",
            picks: [],
            publish_date: scheduledAt?.date ?? start,
            publish_time: scheduledAt?.time ?? "00:05",
            seo: {
              seo_title: ed?.seo_title ?? "",
              meta_description: ed?.meta_description ?? "",
              og_image: mediaItem(ed?.og),
              canonical_url: ed?.canonical_url ?? "",
              schema_type: ed?.schema_type === "CollectionPage" ? "CollectionPage" : "ItemList",
              noindex: ed?.noindex ?? false,
            },
          }}
        />
      </Section>
    </div>
  );
}

export default function ReleasesPage(props: PageProps<"/admin/releases">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ReleasesBody {...props} />
    </Suspense>
  );
}
