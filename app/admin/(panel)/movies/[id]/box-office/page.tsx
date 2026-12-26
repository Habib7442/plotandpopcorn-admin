import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/admin/db";
import { siteOrigin } from "@/lib/admin/editor";
import { param } from "@/lib/admin/list";
import { formatIST } from "@/lib/format";
import * as t from "@/lib/admin/table";
import { BO_HEADER, BO_LANGUAGES, BO_METRICS, BO_REGIONS, KIND_BADGE, labelOf, shortDate } from "@/lib/admin/release";
import { computeTracker, formatAmount, type BoGroup, type BoRow } from "@/lib/admin/boxoffice";
import { EditorHeader } from "@/components/admin/editor/EditorHeader";
import { Section } from "@/components/admin/editor/EditorBits";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { NoticeBanner } from "@/components/admin/StatusBanner";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { PasteRows } from "@/components/admin/PasteRows";
import { RowAction } from "@/components/admin/RowAction";
import { FigureForm, type FigureValues } from "./FigureForm";
import { deleteFigure, pasteFigures, publishPendingFigures, setFigureLive } from "./actions";

type Props = PageProps<"/admin/movies/[id]/box-office">;

type Entry = Omit<BoRow, "source_publisher" | "source_url"> & {
  note: string | null;
  updated_at: string;
  sources: { id: string; publisher: string; url: string; source_type: string } | null;
};

async function loadMovie(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const supabase = await createClient();
  return must(
    await supabase.from("movies").select("id, title, year, slug, status, release_date_india, tracker_status, tracker_updated_at").eq("id", id).maybeSingle(),
    "the movie",
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const m = await loadMovie(id);
  return { title: m ? `Box office: ${m.title} (${m.year})` : "Movie not found" };
}

const TABLE_LIMIT = 2000;
const PAGE = 1000;

/** Every figure of the movie, read in pages of 1,000 (the API's row cap). */
async function loadEntries(supabase: Awaited<ReturnType<typeof createClient>>, movieId: string, oldestFirst: boolean): Promise<Entry[]> {
  const out: Entry[] = [];
  for (let from = 0; from < 50_000; from += PAGE) {
    const res = await supabase
      .from("box_office_entries")
      .select("id, date, day_number, region, metric, language_version, amount, unit, kind, is_cumulative, is_live, note, updated_at, source_id, sources(id, publisher, url, source_type)")
      .eq("movie_id", movieId)
      .order("date", { ascending: oldestFirst })
      .order("kind")
      .order("region")
      .order("id")
      .range(from, from + PAGE - 1);
    const page = (must(res, "box office figures") ?? []) as unknown as Entry[];
    out.push(...page);
    if (page.length < PAGE) break;
  }
  return out;
}

// PRD 8.8 Box office tracker editor
async function TrackerBody({ params, searchParams }: Props) {
  const me = await requireStaff();
  const { id } = await params;
  const sp = await searchParams;
  const m = await loadMovie(id);
  if (!m) notFound();
  const supabase = await createClient();
  const oldestFirst = param(sp, "sort") === "asc";
  const [entries, origin] = await Promise.all([loadEntries(supabase, id, oldestFirst), siteOrigin(supabase)]);
  // All rows feed the preview, the pending count and Edit; only the table is cut.
  const rows: BoRow[] = entries.map((e) => ({ ...e, amount: Number(e.amount), source_publisher: e.sources?.publisher ?? "Unknown", source_url: e.sources?.url ?? "" }));
  const pending = entries.filter((e) => !e.is_live);
  const groups = computeTracker(rows);
  const editing = entries.find((e) => e.id === param(sp, "edit"));
  const shown = entries.slice(0, TABLE_LIMIT);
  const trackerLive = m.status === "published" && m.tracker_status === "published";
  const liveUrl = `${origin}/box-office/${m.slug}`;
  const isAdmin = me.role === "admin";

  const initial: FigureValues = editing
    ? {
        id: editing.id,
        date: editing.date,
        day_number: String(editing.day_number),
        region: editing.region,
        metric: editing.metric,
        language_version: editing.language_version,
        amount: String(editing.amount),
        unit: editing.unit,
        kind: editing.kind,
        is_cumulative: editing.is_cumulative,
        note: editing.note ?? "",
        source: editing.sources ? { id: editing.sources.id, label: editing.sources.publisher, detail: editing.sources.url } : null,
      }
    : { date: "", day_number: "", region: "india", metric: "net", language_version: "all", amount: "", unit: "inr_crore", kind: "estimate", is_cumulative: false, note: "", source: null };

  return (
    <div className="max-w-5xl space-y-6">
      <EditorHeader
        back={{ href: `/admin/movies/${m.id}`, label: `${m.title} (${m.year})` }}
        title={`Box office: ${m.title} (${m.year})`}
        status={m.tracker_status}
        liveUrl={trackerLive ? liveUrl : null}
        updatedAt={m.tracker_updated_at ?? undefined}
        extra={<span>Release date {shortDate(m.release_date_india)}</span>}
      />
      {m.tracker_status !== "published" && (
        <NoticeBanner tone="info">
          The public tracker page is a draft. Rows you publish appear once the page is published in the{" "}
          <Link href={`/admin/movies/${m.id}#pages-heading`} className="font-medium underline underline-offset-4">movie editor, section 9</Link>
          {m.status !== "published" && " (the movie must be published too)"}.
        </NoticeBanner>
      )}
      {param(sp, "saved") === "1" && <NoticeBanner tone="success">Figure saved.</NoticeBanner>}
      {param(sp, "lower") === "1" && <NoticeBanner tone="info">Check it: that running total is lower than the previous one from the same source.</NoticeBanner>}

      <Section
        id="rows"
        title="Figures"
        description={
          <>
            {entries.length} {entries.length === 1 ? "row" : "rows"}, {pending.length} pending.{" "}
            <Link href={`/admin/movies/${m.id}/box-office${oldestFirst ? "" : "?sort=asc"}`} className="font-medium text-foreground underline underline-offset-4">
              {oldestFirst ? "Show newest first" : "Show oldest first"}
            </Link>
          </>
        }
      >
        {pending.length > 0 && (
          <ConfirmDialog
            triggerLabel={`Publish ${pending.length} pending ${pending.length === 1 ? "row" : "rows"}`}
            triggerTestId="publish-pending"
            title={`Publish ${pending.length} pending ${pending.length === 1 ? "row" : "rows"}?`}
            confirmLabel="Publish rows"
            action={publishPendingFigures}
            hidden={{ movie_id: m.id, ids: pending.map((p) => p.id).join(",") }}
            danger={false}
          >
            <p>These figures will show on the public tracker:</p>
            <ul className="max-h-60 list-disc space-y-1 overflow-y-auto pl-5 text-foreground">
              {pending.map((p) => (
                <li key={p.id}>
                  {p.date} (day {p.day_number}): {labelOf(BO_REGIONS, p.region)} {labelOf(BO_METRICS, p.metric).toLowerCase()} {formatAmount(Number(p.amount), p.unit)}
                  {p.is_cumulative ? " total" : ""}, {KIND_BADGE[p.kind]}, {p.sources?.publisher}
                </li>
              ))}
            </ul>
          </ConfirmDialog>
        )}
        {entries.length > TABLE_LIMIT && (
          <p className="text-xs text-muted-foreground">Showing the first {TABLE_LIMIT} of {entries.length} rows. The preview below uses all of them.</p>
        )}
        <div className={t.tableWrap}>
          <table className={t.table}>
            <thead className={t.thead}>
              <tr>
                <th scope="col" className={t.th}>Day</th>
                <th scope="col" className={t.th}>Date</th>
                <th scope="col" className={t.th}>Region</th>
                <th scope="col" className={t.th}>Metric</th>
                <th scope="col" className={t.th}>Language</th>
                <th scope="col" className={t.th}>Amount</th>
                <th scope="col" className={t.th}>Kind</th>
                <th scope="col" className={t.th}>Source</th>
                <th scope="col" className={t.th}>Cumulative?</th>
                <th scope="col" className={t.th}>Live</th>
                <th scope="col" className={t.th}>Updated</th>
                <th scope="col" className={t.th}>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {shown.map((e) => {
                const name = `${e.date} ${labelOf(BO_REGIONS, e.region)} ${e.metric} ${e.kind === "makers_claim" ? "makers' claim" : "estimate"}${e.is_cumulative ? " total" : ""} from ${e.sources?.publisher ?? "source"}`;
                return (
                  <tr key={e.id} className={`${t.tr} ${editing?.id === e.id ? "bg-muted/40" : ""}`}>
                    <td className={`${t.tdTitle} tabular-nums font-medium`}>Day {e.day_number}</td>
                    <td data-label="Date" className={`${t.td} whitespace-nowrap`}>{e.date}</td>
                    <td data-label="Region" className={t.td}>{labelOf(BO_REGIONS, e.region)}</td>
                    <td data-label="Metric" className={t.td}>{labelOf(BO_METRICS, e.metric)}</td>
                    <td data-label="Language" className={t.td}>{labelOf(BO_LANGUAGES, e.language_version)}</td>
                    <td data-label="Amount" className={`${t.td} whitespace-nowrap tabular-nums`}>{formatAmount(Number(e.amount), e.unit)}</td>
                    <td data-label="Kind" className={t.td}>
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${e.kind === "makers_claim" ? "bg-warning-soft text-warning" : "bg-muted text-foreground"}`}>{KIND_BADGE[e.kind]}</span>
                    </td>
                    <td data-label="Source" className={t.td}>
                      {e.sources ? (
                        <a href={e.sources.url} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline">{e.sources.publisher}</a>
                      ) : "—"}
                    </td>
                    <td data-label="Cumulative?" className={t.td}>{e.is_cumulative ? "Yes" : "No"}</td>
                    <td data-label="Live" className={t.td}>{e.is_live ? <span className="text-success">Live</span> : <span className="text-muted-foreground">Pending</span>}</td>
                    <td data-label="Updated" className={`${t.td} whitespace-nowrap text-xs`}>{formatIST(e.updated_at)}</td>
                    <td className={t.tdActions}>
                      <div className="flex flex-wrap items-start gap-2">
                        <Link href={`/admin/movies/${m.id}/box-office?edit=${e.id}#figure-heading`} className={`${t.rowLink} self-center`}>
                          Edit<span className="sr-only"> {name}</span>
                        </Link>
                        <RowAction action={setFigureLive} hidden={{ movie_id: m.id, id: e.id, live: e.is_live ? "0" : "1" }} label={e.is_live ? "Unpublish" : "Publish"} srLabel={name} />
                        {isAdmin && (
                          <ConfirmDialog triggerLabel="Delete" title="Delete this figure?" confirmLabel="Delete figure" action={deleteFigure} hidden={{ movie_id: m.id, id: e.id }}>
                            <p>{name}: {formatAmount(Number(e.amount), e.unit)}. This can&apos;t be undone. To hide it, unpublish it instead.</p>
                          </ConfirmDialog>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {entries.length === 0 && (
                <tr>
                  <td colSpan={12} className="px-4 py-10 text-center text-muted-foreground">No figures yet. Add the first one below.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Section>

      <Section id="preview" title="Public tracker preview" description="What the public page will show once every row here is live. Estimates and makers' claims, and each source, are kept apart and never added together. Pending days are marked.">
        {groups.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing to show yet.</p>
        ) : (
          <div className="grid gap-5 lg:grid-cols-2">
            {(["estimate", "makers_claim"] as const).map((kind) => (
              <div key={kind} className="space-y-4">
                <h3 className="text-sm font-semibold">{kind === "estimate" ? "Estimates" : "Makers' claims"}</h3>
                {groups.filter((g) => g.kind === kind).length === 0 && <p className="text-sm text-muted-foreground">None.</p>}
                {groups.filter((g) => g.kind === kind).map((g) => (
                  <TrackerGroup key={g.key} g={g} />
                ))}
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section id="figure" title={editing ? "Edit figure" : "Add a figure"} description={editing ? "Trackers revise their estimates: editing a live figure is fine and is logged." : "New figures are pending until you publish them."}>
        <FigureForm key={editing?.id ?? "new"} movieId={m.id} releaseDate={m.release_date_india} initial={initial} />
      </Section>

      <Section id="paste" title="Paste rows" description="Add many figures at once. Rows are added as pending.">
        <PasteRows
          action={pasteFigures}
          header={BO_HEADER}
          hidden={{ movie_id: m.id }}
          allowedSourceTypes={["official", "independent_tracker", "news_outlet"]}
          example={`${BO_HEADER.join(",")}\n2027-01-08,india,net,all,12.50,inr_crore,estimate,no,https://www.sacnilk.com/...,Sacnilk`}
        />
      </Section>
    </div>
  );
}

function TrackerGroup({ g }: { g: BoGroup }) {
  return (
    <div className="rounded-lg border">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b bg-muted/30 px-3 py-2">
        <p className="text-sm font-medium">
          {labelOf(BO_REGIONS, g.region)} {labelOf(BO_METRICS, g.metric).toLowerCase()}
          {g.language_version !== "all" && ` · ${labelOf(BO_LANGUAGES, g.language_version)}`}
          <span className="text-muted-foreground"> · {g.source_publisher}</span>
        </p>
        <p className="text-sm tabular-nums">
          {g.total === null ? (
            <span className="text-xs text-muted-foreground">No total: a day is missing before {g.totalDate}</span>
          ) : (
            <>
              Total <span className="font-semibold">{formatAmount(g.total, g.unit)}</span>
              <span className="text-xs text-muted-foreground"> to {g.totalDate}</span>
            </>
          )}
        </p>
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs text-muted-foreground">
            <th scope="col" className="px-3 py-1.5 text-left font-medium">Day</th>
            <th scope="col" className="px-3 py-1.5 text-left font-medium">Date</th>
            <th scope="col" className="px-3 py-1.5 text-right font-medium">Day&apos;s figure</th>
            <th scope="col" className="px-3 py-1.5 text-right font-medium">Running total</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {g.days.map((d) => (
            <tr key={d.date}>
              <td className="px-3 py-1.5 tabular-nums">{d.day_number === 0 ? "Previews" : d.day_number}</td>
              <td className="px-3 py-1.5">
                {d.date}
                {d.pending && <span className="ml-1.5 text-xs text-warning">pending</span>}
              </td>
              <td className="px-3 py-1.5 text-right tabular-nums">{formatAmount(d.daily, g.unit)}</td>
              <td className={`px-3 py-1.5 text-right tabular-nums ${d.runningComputed ? "text-muted-foreground" : ""}`} title={d.runningComputed ? "Computed from day figures" : undefined}>
                {formatAmount(d.running, g.unit)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function TrackerPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <TrackerBody {...props} />
    </Suspense>
  );
}
