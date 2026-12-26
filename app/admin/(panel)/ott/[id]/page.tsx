import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/admin/db";
import { ottWeekStart, weekLabel } from "@/lib/admin/release";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { EditorHeader } from "@/components/admin/editor/EditorHeader";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { NoticeBanner } from "@/components/admin/StatusBanner";
import { OttForm } from "../OttForm";
import { deleteOtt } from "../actions";

type Props = PageProps<"/admin/ott/[id]">;

type Ott = {
  id: string;
  platform_id: string;
  release_date: string | null;
  date_precision: string;
  release_type: string;
  season_number: number | null;
  languages: string[];
  confirmed: boolean;
  note: string | null;
  is_live: boolean;
  updated_at: string;
  movies: { id: string; title: string; year: number; slug: string; status: string } | null;
  sources: { id: string; publisher: string; url: string } | null;
};

async function load(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const supabase = await createClient();
  return must(
    await supabase
      .from("ott_releases")
      .select("id, platform_id, release_date, date_precision, release_type, season_number, languages, confirmed, note, is_live, updated_at, movies(id, title, year, slug, status), sources(id, publisher, url)")
      .eq("id", id)
      .maybeSingle(),
    "the OTT release",
  ) as unknown as Ott | null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const o = await load(id);
  return { title: o ? `Edit OTT release: ${o.movies?.title ?? ""}` : "OTT release not found" };
}

async function EditOttBody({ params, searchParams }: Props) {
  const me = await requireStaff();
  const { id } = await params;
  const sp = await searchParams;
  const o = await load(id);
  if (!o) notFound();
  const supabase = await createClient();
  const { data: platforms } = await supabase.from("platforms").select("id, name, is_active").order("sort_order").order("name");
  const list = ((platforms ?? []) as { id: string; name: string; is_active: boolean }[])
    .filter((p) => p.is_active || p.id === o.platform_id)
    .map((p) => ({ id: p.id, name: p.is_active ? p.name : `${p.name} (inactive)` }));
  const week = o.release_date && o.date_precision === "day" ? ottWeekStart(o.release_date) : null;

  return (
    <div className="max-w-3xl space-y-6">
      <EditorHeader
        back={{ href: week ? `/admin/ott?week=${week}` : "/admin/ott", label: week ? `OTT releases, ${weekLabel(week)}` : "OTT releases" }}
        title={`Edit OTT release: ${o.movies ? `${o.movies.title} (${o.movies.year})` : ""}`}
        status={o.is_live ? "published" : "draft"}
        updatedAt={o.updated_at}
        extra={week ? <Link href={`/admin/ott/weeks/${week}`} className="font-medium text-foreground underline underline-offset-4">Weekly edition</Link> : undefined}
      />
      {o.movies && o.movies.status !== "published" && (
        <NoticeBanner tone="info">
          {o.is_live ? "This release is live but hidden on the site" : "This release will stay hidden on the site when you publish it"}: the movie page for{" "}
          <Link href={`/admin/movies/${o.movies.id}`} className="font-medium underline underline-offset-4">
            {o.movies.title}
          </Link>{" "}
          is {o.movies.status === "draft" ? "still a draft" : o.movies.status}. Publish the movie page to show it.
        </NoticeBanner>
      )}
      <OttForm
        platforms={list}
        initialState={sp.saved === "1" ? { status: "success", message: "OTT release saved." } : undefined}
        initial={{
          id: o.id,
          movie: o.movies ? { id: o.movies.id, label: `${o.movies.title} (${o.movies.year})`, slug: o.movies.slug } : null,
          platform_id: o.platform_id,
          release_date: o.release_date ?? "",
          date_precision: o.date_precision,
          release_type: o.release_type,
          season_number: o.season_number ? String(o.season_number) : "",
          languages: o.languages,
          confirmed: o.confirmed,
          source: o.sources ? { id: o.sources.id, label: o.sources.publisher, detail: o.sources.url } : null,
          note: o.note ?? "",
          is_live: o.is_live,
        }}
      />
      {me.role === "admin" && (
        <section aria-labelledby="danger-heading" className="space-y-3 rounded-xl border border-destructive/30 p-4">
          <h2 id="danger-heading" className="text-sm font-semibold">Delete</h2>
          <ConfirmDialog triggerLabel="Delete OTT release" title="Delete this OTT release?" confirmLabel="Delete" action={deleteOtt} hidden={{ id: o.id }}>
            <p>This can&apos;t be undone. To hide it, untick Live instead.</p>
          </ConfirmDialog>
        </section>
      )}
    </div>
  );
}

export default function EditOttPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EditOttBody {...props} />
    </Suspense>
  );
}
