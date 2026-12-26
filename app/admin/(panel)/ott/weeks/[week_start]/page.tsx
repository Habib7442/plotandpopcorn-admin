import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/admin/db";
import { siteOrigin } from "@/lib/admin/editor";
import { MEDIA_COLUMNS, mediaItem } from "@/lib/admin/picker-items";
import { isoToIst } from "@/lib/format";
import { addDays, dayLabel, isFriday, sitePaths, weekLabel, weekRangeText } from "@/lib/admin/release";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { EditorHeader } from "@/components/admin/editor/EditorHeader";
import { NoticeBanner } from "@/components/admin/StatusBanner";
import { EditionForm } from "@/components/admin/EditionForm";

type Props = PageProps<"/admin/ott/weeks/[week_start]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { week_start } = await params;
  return { title: isFriday(week_start) ? `OTT weekly edition: ${weekLabel(week_start)}` : "Week not found" };
}

type Pick = { id: string; release_date: string; confirmed: boolean; movies: { title: string } | null; platforms: { name: string } | null };

// PRD 8.10 Weekly edition: the public "OTT this week" page for that week.
async function WeekBody({ params }: Props) {
  await requireStaff();
  const { week_start: week } = await params;
  if (!isFriday(week)) notFound();
  const supabase = await createClient();
  const [edRes, relRes, origin] = await Promise.all([
    supabase
      .from("editions")
      .select(`id, title, intro_md, status, publish_at, published_at, updated_at, seo_title, meta_description, canonical_url, schema_type, noindex, og:media!editions_og_image_id_fkey(${MEDIA_COLUMNS}), edition_items(ott_release_id, position)`)
      .eq("edition_type", "ott_week")
      .eq("period_start", week)
      .maybeSingle(),
    supabase
      .from("ott_releases")
      .select("id, release_date, confirmed, movies(title), platforms(name)")
      .eq("date_precision", "day")
      .gte("release_date", week)
      .lte("release_date", addDays(week, 6))
      .order("release_date"),
    siteOrigin(supabase),
  ]);
  const ed = must(edRes, "the weekly edition") as unknown as {
    id: string; title: string; intro_md: string | null; status: string; publish_at: string | null; updated_at: string;
    seo_title: string | null; meta_description: string | null; canonical_url: string | null; schema_type: string; noindex: boolean;
    og: Parameters<typeof mediaItem>[0]; edition_items: { ott_release_id: string | null; position: number }[];
  } | null;
  const releases = (must(relRes, "this week's releases") ?? []) as unknown as Pick[];
  const scheduledAt = ed?.publish_at ? isoToIst(ed.publish_at) : null;

  return (
    <div className="max-w-4xl space-y-6">
      <EditorHeader
        back={{ href: `/admin/ott?week=${week}`, label: `OTT releases, ${weekLabel(week)}` }}
        title={`OTT weekly edition: ${weekLabel(week)}`}
        status={ed?.status ?? "draft"}
        liveUrl={`${origin}${sitePaths.ottWeek(week)}`}
        updatedAt={ed?.updated_at}
        extra={ed?.status === "scheduled" && scheduledAt ? <span>Goes live {scheduledAt.date} at {scheduledAt.time} IST</span> : undefined}
      />
      {!ed && <NoticeBanner tone="info">Not started yet. Save a draft to start this week&apos;s edition.</NoticeBanner>}
      <p className="text-sm text-muted-foreground">
        {releases.length} {releases.length === 1 ? "release" : "releases"} this week ({releases.filter((r) => !r.confirmed).length} not confirmed). The public page lists every live release of the week;{" "}
        <Link href={`/admin/ott?week=${week}`} className="font-medium text-foreground underline underline-offset-4">edit them in OTT releases</Link>.
      </p>
      <EditionForm
        editionType="ott_week"
        periodStart={week}
        status={ed?.status ?? null}
        pickOptions={releases.map((r) => ({ value: r.id, label: `${r.movies?.title ?? "Untitled"} · ${r.platforms?.name ?? ""} · ${dayLabel(r.release_date)}` }))}
        initial={{
          title: ed?.title ?? `New on OTT this week: ${weekRangeText(week)}`,
          intro_md: ed?.intro_md ?? "",
          picks: (ed?.edition_items ?? []).filter((i) => i.ott_release_id).sort((a, b) => a.position - b.position).map((i) => i.ott_release_id!),
          publish_date: scheduledAt?.date ?? week,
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
    </div>
  );
}

export default function WeekEditionPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <WeekBody {...props} />
    </Suspense>
  );
}
