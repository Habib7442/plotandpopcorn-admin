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
import * as t from "@/lib/admin/table";
import { REVIEW_HEADER, SENTIMENTS, labelOf, scoreOutOf10 } from "@/lib/admin/release";
import { EditorHeader } from "@/components/admin/editor/EditorHeader";
import { Section } from "@/components/admin/editor/EditorBits";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { NoticeBanner } from "@/components/admin/StatusBanner";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { PasteRows } from "@/components/admin/PasteRows";
import { RowAction } from "@/components/admin/RowAction";
import { ReviewForm, type ReviewValues } from "./ReviewForm";
import { deleteReview, moveReview, pasteReviews, publishPendingReviews, setReviewLive } from "./actions";

type Props = PageProps<"/admin/movies/[id]/reviews">;

type Review = {
  id: string;
  outlet: string;
  critic_name: string | null;
  url: string;
  published_on: string | null;
  rating_value: number | null;
  rating_scale: number | null;
  sentiment: string | null;
  verdict_line: string;
  quote: string | null;
  youtube_id: string | null;
  is_live: boolean;
};

async function loadMovie(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const supabase = await createClient();
  return must(
    await supabase.from("movies").select("id, title, year, slug, status, roundup_status, roundup_updated_at").eq("id", id).maybeSingle(),
    "the movie",
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const m = await loadMovie(id);
  return { title: m ? `Reviews: ${m.title} (${m.year})` : "Movie not found" };
}

const SENTIMENT_TONE: Record<string, string> = {
  positive: "bg-success-soft text-success",
  mixed: "bg-warning-soft text-warning",
  negative: "bg-destructive-soft text-destructive",
};

// PRD 8.9 Reviews roundup editor
async function RoundupBody({ params, searchParams }: Props) {
  const me = await requireStaff();
  const { id } = await params;
  const sp = await searchParams;
  const m = await loadMovie(id);
  if (!m) notFound();
  const supabase = await createClient();
  const [res, origin] = await Promise.all([
    supabase
      .from("reviews")
      .select("id, outlet, critic_name, url, published_on, rating_value, rating_scale, sentiment, verdict_line, quote, youtube_id, is_live")
      .eq("movie_id", id)
      .order("position")
      .order("created_at"),
    siteOrigin(supabase),
  ]);
  const reviews = (must(res, "reviews") ?? []) as Review[];
  const pending = reviews.filter((r) => !r.is_live);
  const editing = reviews.find((r) => r.id === param(sp, "edit"));
  const live = m.status === "published" && m.roundup_status === "published";
  const isAdmin = me.role === "admin";
  const counts = Object.fromEntries(SENTIMENTS.map((s) => [s.value, reviews.filter((r) => r.sentiment === s.value).length]));

  const initial: ReviewValues = editing
    ? {
        id: editing.id,
        outlet: editing.outlet,
        critic_name: editing.critic_name ?? "",
        url: editing.url,
        published_on: editing.published_on ?? "",
        rating_value: editing.rating_value === null ? "" : String(Number(editing.rating_value)),
        rating_scale: editing.rating_scale === null ? "" : String(editing.rating_scale),
        sentiment: editing.sentiment ?? "",
        verdict_line: editing.verdict_line,
        quote: editing.quote ?? "",
      }
    : { outlet: "", critic_name: "", url: "", published_on: "", rating_value: "", rating_scale: "", sentiment: "positive", verdict_line: "", quote: "" };

  return (
    <div className="max-w-5xl space-y-6">
      <EditorHeader
        back={{ href: `/admin/movies/${m.id}`, label: `${m.title} (${m.year})` }}
        title={`Reviews: ${m.title} (${m.year})`}
        status={m.roundup_status}
        liveUrl={live ? `${origin}/reviews/${m.slug}` : null}
        updatedAt={m.roundup_updated_at ?? undefined}
        extra={<span>{counts.positive} positive · {counts.mixed} mixed · {counts.negative} negative</span>}
      />
      {m.roundup_status !== "published" && (
        <NoticeBanner tone="info">
          The public roundup page is a draft. Lines you publish appear once the page is published in the{" "}
          <Link href={`/admin/movies/${m.id}#pages-heading`} className="font-medium underline underline-offset-4">movie editor, section 9</Link>
          {m.status !== "published" && " (the movie must be published too)"}.
        </NoticeBanner>
      )}
      {param(sp, "saved") === "1" && <NoticeBanner tone="success">Review line saved.</NoticeBanner>}
      {param(sp, "copy") === "1" && <NoticeBanner tone="info">Check it: our summary shares more than 8 words in a row with the quote. Put the summary in our own words.</NoticeBanner>}

      <Section id="rows" title="Review lines" description={`${reviews.length} ${reviews.length === 1 ? "line" : "lines"}, ${pending.length} pending. Shown on the public page in this order.`}>
        {pending.length > 0 && (
          <ConfirmDialog
            triggerLabel={`Publish ${pending.length} pending ${pending.length === 1 ? "line" : "lines"}`}
            triggerTestId="publish-pending"
            title={`Publish ${pending.length} pending ${pending.length === 1 ? "line" : "lines"}?`}
            confirmLabel="Publish lines"
            action={publishPendingReviews}
            hidden={{ movie_id: m.id, ids: pending.map((p) => p.id).join(",") }}
            danger={false}
          >
            <p>These lines will show on the public roundup:</p>
            <ul className="max-h-60 list-disc space-y-1 overflow-y-auto pl-5 text-foreground">
              {pending.map((p) => (
                <li key={p.id}>
                  {p.outlet}
                  {p.critic_name ? ` (${p.critic_name})` : ""}: {p.sentiment ? labelOf(SENTIMENTS, p.sentiment) : "No sentiment"}
                  {p.youtube_id ? " (video)" : ""}
                </li>
              ))}
            </ul>
          </ConfirmDialog>
        )}
        <div className={t.tableWrap}>
          <table className={t.table}>
            <thead className={t.thead}>
              <tr>
                <th scope="col" className={t.th}>Outlet</th>
                <th scope="col" className={t.th}>Critic</th>
                <th scope="col" className={t.th}>Score</th>
                <th scope="col" className={t.th}>Sentiment</th>
                <th scope="col" className={t.th}>Our summary</th>
                <th scope="col" className={t.th}>Live</th>
                <th scope="col" className={t.th}>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {reviews.map((r, i) => {
                const name = `${r.outlet}${r.critic_name ? ` by ${r.critic_name}` : ""}`;
                return (
                  <tr key={r.id} className={`${t.tr} ${editing?.id === r.id ? "bg-muted/40" : ""}`}>
                    <td className={`${t.tdTitle} font-medium`}>
                      <a href={r.url} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline">{r.outlet}</a>
                      {r.youtube_id && <span className="ml-1.5 inline-flex rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">Video</span>}
                    </td>
                    <td data-label="Critic" className={t.td}>{r.critic_name ?? "—"}</td>
                    <td data-label="Score" className={`${t.td} whitespace-nowrap tabular-nums`}>
                      {r.rating_value !== null && r.rating_scale ? `${Number(r.rating_value)}/${r.rating_scale}` : "No score"}
                    </td>
                    <td data-label="Sentiment" className={t.td}>
                      {r.sentiment ? (
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${SENTIMENT_TONE[r.sentiment]}`}>{labelOf(SENTIMENTS, r.sentiment)}</span>
                      ) : (
                        <span className="text-muted-foreground">Not stated</span>
                      )}
                    </td>
                    <td data-label="Our summary" className={`${t.td} min-w-56`}>{r.verdict_line}</td>
                    <td data-label="Live" className={t.td}>{r.is_live ? <span className="text-success">Live</span> : <span className="text-muted-foreground">Pending</span>}</td>
                    <td className={t.tdActions}>
                      <div className="flex flex-wrap items-start gap-2">
                        <Link href={`/admin/movies/${m.id}/reviews?edit=${r.id}#review-heading`} className={`${t.rowLink} self-center`}>
                          Edit<span className="sr-only"> {name}</span>
                        </Link>
                        <RowAction action={setReviewLive} hidden={{ movie_id: m.id, id: r.id, live: r.is_live ? "0" : "1" }} label={r.is_live ? "Unpublish" : "Publish"} srLabel={name} />
                        {i > 0 && <RowAction action={moveReview} hidden={{ movie_id: m.id, id: r.id, direction: "up" }} label="Up" srLabel={`Move ${name} up`} pendingText="Moving…" />}
                        {i < reviews.length - 1 && <RowAction action={moveReview} hidden={{ movie_id: m.id, id: r.id, direction: "down" }} label="Down" srLabel={`Move ${name} down`} pendingText="Moving…" />}
                        {isAdmin && (
                          <ConfirmDialog triggerLabel="Delete" title="Delete this review line?" confirmLabel="Delete line" action={deleteReview} hidden={{ movie_id: m.id, id: r.id }}>
                            <p>{name}. This can&apos;t be undone. To hide it, unpublish it instead.</p>
                          </ConfirmDialog>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {reviews.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">No review lines yet. Add the first one below.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {reviews.some((r) => r.rating_value !== null) && (
          <p className="text-xs text-muted-foreground">
            Average score (for the panel only, not shown publicly as a rating):{" "}
            {(() => {
              const s = reviews.map((r) => scoreOutOf10(r.rating_value, r.rating_scale)).filter((x): x is number => x !== null);
              return `${(s.reduce((a, b) => a + b, 0) / s.length).toFixed(1)}/10 from ${s.length}`;
            })()}
          </p>
        )}
      </Section>

      <Section id="review" title={editing ? "Edit review line" : "Add a review line"} description="Other outlets' reviews, summed up in our words with a link. No star ratings of ours.">
        <ReviewForm key={editing?.id ?? "new"} movieId={m.id} initial={initial} />
      </Section>

      <Section id="paste" title="Paste rows" description="Add many lines at once. Quotes are added one by one in the form. Rows are added as pending.">
        <PasteRows
          action={pasteReviews}
          header={REVIEW_HEADER}
          hidden={{ movie_id: m.id }}
          example={`${REVIEW_HEADER.join(",")}\nThe Hindu,Critic Name,https://www.thehindu.com/...,2027-01-08,3.5,5,positive,"A sharp, well-acted thriller that loses steam late"`}
        />
      </Section>
    </div>
  );
}

export default function RoundupPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <RoundupBody {...props} />
    </Suspense>
  );
}
