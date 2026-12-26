import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/admin/db";
import { param } from "@/lib/admin/list";
import { addDays, isMonday, weekLabel } from "@/lib/admin/release";
import { CHART_HEADER, CHARTS, chartLabel, isChart } from "@/lib/admin/songs";
import * as t from "@/lib/admin/table";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { PasteRows } from "@/components/admin/PasteRows";
import { RowAction } from "@/components/admin/RowAction";
import { EditorHeader } from "@/components/admin/editor/EditorHeader";
import { Section } from "@/components/admin/editor/EditorBits";
import { ChartRowForm, type ChartRowValues } from "../../ChartRowForm";
import { deleteChartEntry, pasteChart, publishPendingChart, setChartEntryLive } from "../../actions";

type Props = PageProps<"/admin/charts/[chart]/[week_start]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { chart, week_start } = await params;
  return { title: isChart(chart) && isMonday(week_start) ? `${chartLabel(chart)}: ${weekLabel(week_start)}` : "Chart week not found" };
}

type Row = {
  id: string;
  position: number;
  previous_position: number | null;
  is_live: boolean;
  songs: { id: string; title: string; slug: string; movies: { title: string; year: number } | null } | null;
  sources: { id: string; publisher: string; url: string } | null;
};

function movement(r: Pick<Row, "position" | "previous_position">): string {
  if (r.previous_position === null) return "New";
  const d = r.previous_position - r.position;
  return d === 0 ? "Same" : d > 0 ? `Up ${d}` : `Down ${-d}`;
}

// PRD 8.13 chart week editor
async function ChartWeekBody({ params, searchParams }: Props) {
  const me = await requireStaff();
  const { chart, week_start: week } = await params;
  const sp = await searchParams;
  if (!isChart(chart) || !isMonday(week)) notFound();
  const supabase = await createClient();
  const res = await supabase
    .from("chart_entries")
    .select("id, position, previous_position, is_live, songs(id, title, slug, movies(title, year)), sources(id, publisher, url)")
    .eq("chart", chart)
    .eq("week_start", week)
    .order("position");
  const rows = (must(res, "chart positions") ?? []) as unknown as Row[];
  const pending = rows.filter((r) => !r.is_live);
  const editing = rows.find((r) => r.id === param(sp, "edit"));
  const lastSource = rows[rows.length - 1]?.sources ?? null;
  const initial: ChartRowValues = editing
    ? {
        id: editing.id,
        position: String(editing.position),
        previous_position: editing.previous_position === null ? "" : String(editing.previous_position),
        song: editing.songs ? { id: editing.songs.id, label: editing.songs.title, slug: editing.songs.slug } : null,
        source: editing.sources ? { id: editing.sources.id, label: editing.sources.publisher, detail: editing.sources.url } : null,
      }
    : {
        position: String(Math.min(100, (rows[rows.length - 1]?.position ?? 0) + 1)),
        previous_position: "",
        song: null,
        source: lastSource ? { id: lastSource.id, label: lastSource.publisher, detail: lastSource.url } : null,
      };
  const hidden = { chart, week_start: week };

  return (
    <div className="max-w-5xl space-y-6">
      <EditorHeader
        back={{ href: "/admin/songs", label: "Songs & charts" }}
        title={`${chartLabel(chart)}: ${weekLabel(week)}`}
        extra={
          <span className="flex flex-wrap gap-x-4">
            <Link href={`/admin/charts/${chart}/${addDays(week, -7)}`} className="underline underline-offset-4">← Previous week</Link>
            <Link href={`/admin/charts/${chart}/${addDays(week, 7)}`} className="underline underline-offset-4">Next week →</Link>
            <Link href={`/admin/songs/weeks/${week}`} className="font-medium text-foreground underline underline-offset-4">Songs edition for this week</Link>
          </span>
        }
      />
      <nav aria-label="Other charts" className="flex flex-wrap gap-2 text-sm">
        {CHARTS.map((c) => (
          <Link
            key={c.value}
            href={`/admin/charts/${c.value}/${week}`}
            aria-current={c.value === chart ? "page" : undefined}
            className={`rounded-full border px-3 py-1 ${c.value === chart ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}
          >
            {c.label}
          </Link>
        ))}
      </nav>

      <Section id="rows" title="Positions" description={`${rows.length} ${rows.length === 1 ? "row" : "rows"}, ${pending.length} pending.`}>
        {pending.length > 0 && (
          <ConfirmDialog
            triggerLabel={`Publish ${pending.length} pending ${pending.length === 1 ? "row" : "rows"}`}
            triggerTestId="publish-pending"
            title={`Publish ${pending.length} pending ${pending.length === 1 ? "row" : "rows"}?`}
            confirmLabel="Publish rows"
            action={publishPendingChart}
            hidden={hidden}
            danger={false}
          >
            <p>They will show on the public songs page for this week.</p>
          </ConfirmDialog>
        )}
        <div className={t.tableWrap}>
          <table className={t.table}>
            <thead className={t.thead}>
              <tr>
                <th scope="col" className={t.th}>Pos.</th>
                <th scope="col" className={t.th}>Song</th>
                <th scope="col" className={t.th}>Movement</th>
                <th scope="col" className={t.th}>Source</th>
                <th scope="col" className={t.th}>Live</th>
                <th scope="col" className={t.th}>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => {
                const name = `No. ${r.position}${r.songs ? `, ${r.songs.title}` : ""}`;
                return (
                  <tr key={r.id} className={`${t.tr} ${editing?.id === r.id ? "bg-muted/40" : ""}`}>
                    <td data-label="Pos." className={`${t.td} tabular-nums font-semibold`}>{r.position}</td>
                    <td className={`${t.tdTitle} font-medium`}>
                      {r.songs ? <Link href={`/admin/songs/${r.songs.id}`} className="underline-offset-4 hover:underline">{r.songs.title}</Link> : "—"}
                      {r.songs?.movies && <span className="block text-xs font-normal text-muted-foreground">{r.songs.movies.title} ({r.songs.movies.year})</span>}
                    </td>
                    <td data-label="Movement" className={t.td}>{movement(r)}{r.previous_position !== null ? <span className="text-muted-foreground"> (was {r.previous_position})</span> : null}</td>
                    <td data-label="Source" className={t.td}>{r.sources ? <a href={r.sources.url} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline">{r.sources.publisher}</a> : "—"}</td>
                    <td data-label="Live" className={t.td}>{r.is_live ? <span className="text-success">Live</span> : <span className="text-muted-foreground">Pending</span>}</td>
                    <td className={t.tdActions}>
                      <div className="flex flex-wrap items-start gap-2">
                        <Link href={`/admin/charts/${chart}/${week}?edit=${r.id}#row-form-heading`} className={`${t.rowLink} self-center`}>Edit<span className="sr-only"> {name}</span></Link>
                        <RowAction action={setChartEntryLive} hidden={{ ...hidden, id: r.id, live: r.is_live ? "0" : "1" }} label={r.is_live ? "Unpublish" : "Publish"} srLabel={name} />
                        {me.role === "admin" && (
                          <ConfirmDialog triggerLabel="Delete" title="Delete this row?" confirmLabel="Delete row" action={deleteChartEntry} hidden={{ ...hidden, id: r.id }}>
                            <p>{name}. This can&apos;t be undone.</p>
                          </ConfirmDialog>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">No positions for this week yet. Add rows below, or paste them.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Section>

      <section aria-labelledby="row-form-heading" className="space-y-4 rounded-xl border bg-card p-4 sm:p-6">
        <h2 id="row-form-heading" className="text-base font-semibold">{editing ? "Edit row" : "Add a row"}</h2>
        <ChartRowForm key={editing?.id ?? "new"} chart={chart} weekStart={week} initial={initial} />
      </section>

      <Section id="paste" title="Paste rows" description="CSV with a header row. Songs are matched by title (and movie). A title with a movie_slug and no match creates the song.">
        <PasteRows
          action={pasteChart}
          header={CHART_HEADER}
          hidden={hidden}
          allowedSourceTypes={["chart"]}
          example={`${CHART_HEADER.join(",")}\n1,Song title,king-2026,3,https://charts.youtube.com/charts/TopSongs/in/weekly`}
        />
      </Section>
    </div>
  );
}

export default function ChartWeekPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ChartWeekBody {...props} />
    </Suspense>
  );
}
