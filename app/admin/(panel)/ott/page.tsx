import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/admin/db";
import { listHref, param } from "@/lib/admin/list";
import { todayIST } from "@/lib/format";
import * as t from "@/lib/admin/table";
import { OTT_HEADER, OTT_LANGUAGES, OTT_TYPES, addDays, dayLabel, isDate, isFriday, labelOf, ottWeekStart, weekLabel } from "@/lib/admin/release";
import { PageHeader } from "@/components/admin/PageHeader";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { FilterBar, FilterSelect } from "@/components/admin/FilterBar";
import { NoticeBanner } from "@/components/admin/StatusBanner";
import { StatusBadge, Section } from "@/components/admin/editor/EditorBits";
import { PasteRows } from "@/components/admin/PasteRows";
import { RowAction } from "@/components/admin/RowAction";
import { Button } from "@/components/ui/button";
import { pasteOtt, setOttLive } from "./actions";

export const metadata: Metadata = { title: "OTT releases" };

type Row = {
  id: string;
  release_date: string | null;
  date_precision: string;
  release_type: string;
  season_number: number | null;
  languages: string[];
  confirmed: boolean;
  is_live: boolean;
  movies: { id: string; title: string; year: number; status: string } | null;
  platforms: { name: string } | null;
};

const SELECT = "id, release_date, date_precision, release_type, season_number, languages, confirmed, is_live, movies(id, title, year, status), platforms(name)";
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// PRD 8.10: grouped by OTT week (Friday to Thursday, IST).
async function OttBody({ searchParams }: PageProps<"/admin/ott">) {
  await requireStaff();
  const sp = await searchParams;
  const thisWeek = ottWeekStart(todayIST());
  const rawWeek = param(sp, "week");
  const week = isFriday(rawWeek) ? rawWeek : isDate(rawWeek) ? ottWeekStart(rawWeek) : thisWeek;
  const end = addDays(week, 6);
  const platform = param(sp, "platform");
  const confirmed = param(sp, "confirmed");
  const language = param(sp, "language");
  const type = param(sp, "type");

  const supabase = await createClient();
  let query = supabase.from("ott_releases").select(SELECT).eq("date_precision", "day").gte("release_date", week).lte("release_date", end);
  if (platform) query = query.eq("platform_id", platform);
  if (confirmed === "1" || confirmed === "0") query = query.eq("confirmed", confirmed === "1");
  if ((OTT_LANGUAGES as readonly string[]).includes(language)) query = query.contains("languages", [language]);
  if (OTT_TYPES.some((o) => o.value === type)) query = query.eq("release_type", type);

  const [rowsRes, undatedRes, platformsRes, editionRes] = await Promise.all([
    query.order("release_date").order("created_at").limit(500),
    supabase.from("ott_releases").select(SELECT).neq("date_precision", "day").or(`release_date.is.null,release_date.gte.${todayIST().slice(0, 7)}-01`).order("release_date", { nullsFirst: false }).limit(50),
    supabase.from("platforms").select("id, name, slug, is_active").order("sort_order").order("name"),
    supabase.from("editions").select("id, status, publish_at, title").eq("edition_type", "ott_week").eq("period_start", week).maybeSingle(),
  ]);
  const rows = (must(rowsRes, "OTT releases") ?? []) as unknown as Row[];
  const undated = (undatedRes.data ?? []) as unknown as Row[];
  const platforms = (platformsRes.data ?? []) as { id: string; name: string; slug: string; is_active: boolean }[];
  const edition = editionRes.data as { id: string; status: string; publish_at: string | null; title: string } | null;
  const hasFilters = Boolean(platform || confirmed || language || type);
  const base = "/admin/ott";

  return (
    <div className="space-y-6">
      <PageHeader
        title="OTT releases"
        description="What lands on streaming each week. Weeks run Friday to Thursday (IST)."
        actions={
          <Button asChild className="h-9 px-4">
            <Link href="/admin/ott/new" data-testid="new-ott">
              <Plus className="size-4" aria-hidden="true" />
              New OTT release
            </Link>
          </Button>
        }
      />
      {param(sp, "deleted") === "1" && <NoticeBanner tone="success">OTT release deleted.</NoticeBanner>}

      <nav aria-label="Weeks" className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" className="h-8 px-3">
          <Link href={listHref(base, sp, { week: addDays(week, -7) })}>Previous week</Link>
        </Button>
        <Button asChild variant={week === thisWeek ? "default" : "outline"} className="h-8 px-3">
          <Link href={listHref(base, sp, { week: null })} aria-current={week === thisWeek ? "page" : undefined}>This week</Link>
        </Button>
        <Button asChild variant="outline" className="h-8 px-3">
          <Link href={listHref(base, sp, { week: addDays(week, 7) })}>Next week</Link>
        </Button>
        <h2 className="ml-1 text-base font-semibold">
          {weekLabel(week)}
          {week === thisWeek && <span className="ml-2 text-xs font-normal text-muted-foreground">this week</span>}
        </h2>
      </nav>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 text-sm">
        <span className="font-medium">Weekly edition:</span>
        {edition ? <StatusBadge status={edition.status} /> : <span className="text-muted-foreground">not started</span>}
        <Link href={`/admin/ott/weeks/${week}`} className={t.rowLink}>
          {edition ? "Edit weekly edition" : "Start weekly edition"}
        </Link>
      </div>

      <FilterBar action={base} hasFilters={hasFilters}>
        <input type="hidden" name="week" value={week} />
        <FilterSelect label="Platform" name="platform" defaultValue={platform} options={platforms.map((p) => ({ value: p.id, label: p.name }))} />
        <FilterSelect label="Confirmed" name="confirmed" defaultValue={confirmed} options={[{ value: "1", label: "Confirmed" }, { value: "0", label: "Not confirmed" }]} />
        <FilterSelect label="Language" name="language" defaultValue={language} options={OTT_LANGUAGES.map((l) => ({ value: l, label: cap(l) }))} />
        <FilterSelect label="Type" name="type" defaultValue={type} options={[...OTT_TYPES]} />
      </FilterBar>

      <p className="text-xs text-muted-foreground" role="status">
        {rows.length} {rows.length === 1 ? "release" : "releases"} this week
      </p>
      <OttTable rows={rows} empty={hasFilters ? "Nothing matches these filters this week." : "Nothing added for this week yet."} />

      {undated.length > 0 && (
        <Section id="undated" title="Without an exact day" description="Month-only and to-be-announced releases from this month on. They move into a week once the day is known.">
          <OttTable rows={undated} empty="" />
        </Section>
      )}

      <Section id="paste" title="Paste rows" description="Add many releases at once. Rows are added as pending (not live). An empty release_date means to be announced.">
        <PasteRows
          action={pasteOtt}
          header={OTT_HEADER}
          hidden={{}}
          example={`${OTT_HEADER.join(",")}\nking-2026,${platforms[0]?.slug ?? "netflix"},${week},film_after_theatres,hindi|tamil,yes,https://...,Netflix India`}
        />
        <p className="text-xs text-muted-foreground">Platform slugs: {platforms.filter((p) => p.is_active).map((p) => p.slug).join(", ")}. Languages are separated by |.</p>
      </Section>
    </div>
  );
}

function OttTable({ rows, empty }: { rows: Row[]; empty: string }) {
  return (
    <div className={t.tableWrap}>
      <table className={t.table}>
        <thead className={t.thead}>
          <tr>
            <th scope="col" className={t.th}>Title</th>
            <th scope="col" className={t.th}>Platform</th>
            <th scope="col" className={t.th}>Release date</th>
            <th scope="col" className={t.th}>Type</th>
            <th scope="col" className={t.th}>Languages</th>
            <th scope="col" className={t.th}>Confirmed</th>
            <th scope="col" className={t.th}>Live</th>
            <th scope="col" className={t.th}>Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((r) => {
            const name = `${r.movies?.title ?? "Untitled"} on ${r.platforms?.name ?? "platform"}`;
            return (
              <tr key={r.id} className={t.tr}>
                <td className={`${t.tdTitle} font-medium`}>
                  {r.movies ? `${r.movies.title} (${r.movies.year})` : "—"}
                  {r.season_number && <span className="ml-1 text-muted-foreground">S{r.season_number}</span>}
                </td>
                <td data-label="Platform" className={t.td}>{r.platforms?.name ?? "—"}</td>
                <td data-label="Release date" className={`${t.td} whitespace-nowrap`}>
                  {r.date_precision === "day" && r.release_date ? dayLabel(r.release_date) : r.date_precision === "month" && r.release_date ? r.release_date.slice(0, 7) : "To be announced"}
                </td>
                <td data-label="Type" className={t.td}>{labelOf(OTT_TYPES, r.release_type)}</td>
                <td data-label="Languages" className={t.td}>{r.languages.map(cap).join(", ")}</td>
                <td data-label="Confirmed" className={t.td}>{r.confirmed ? "Yes" : <span className="text-warning">Expected</span>}</td>
                <td data-label="Live" className={t.td}>
                  {!r.is_live ? (
                    <span className="text-muted-foreground">Pending</span>
                  ) : r.movies && r.movies.status !== "published" ? (
                    // The public view only shows rows whose movie is published (public prd 9.10).
                    <Link href={`/admin/movies/${r.movies.id}`} className="text-warning underline underline-offset-4" title="Publish the movie page to show this release on the site">
                      Live, but hidden: movie is {r.movies.status}
                    </Link>
                  ) : (
                    <span className="text-success">Live</span>
                  )}
                </td>
                <td className={t.tdActions}>
                  <div className="flex flex-wrap items-start gap-2">
                    <Link href={`/admin/ott/${r.id}`} className={`${t.rowLink} self-center`}>
                      Edit<span className="sr-only"> {name}</span>
                    </Link>
                    <RowAction action={setOttLive} hidden={{ id: r.id, live: r.is_live ? "0" : "1" }} label={r.is_live ? "Unpublish" : "Publish"} srLabel={name} />
                  </div>
                </td>
              </tr>
            );
          })}
          {rows.length === 0 && empty && (
            <tr>
              <td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">{empty}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export default function OttPage(props: PageProps<"/admin/ott">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <OttBody {...props} />
    </Suspense>
  );
}
