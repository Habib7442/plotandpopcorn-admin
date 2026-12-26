import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Plus, UserPlus } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { publicPath, siteOrigin } from "@/lib/admin/editor";
import { ENTITY_LABEL, entityHref } from "@/lib/admin/audit";
import { formatIST, todayIST } from "@/lib/format";
import { addDays, dayLabel, shortDate } from "@/lib/admin/release";
import { linkStatusText } from "@/lib/admin/link-check";
import { NoticeBanner } from "@/components/admin/StatusBanner";
import { PageHeader, SectionLabel } from "@/components/admin/PageHeader";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Dashboard" };

type PostRow = { id: string; title: string; slug: string; updated_at: string; publish_at: string | null; published_at: string | null };
type Audit = { id: number; at: string; actor_id: string | null; actor_kind: string; action: string; entity_type: string; entity_id: string | null; summary: string | null; diff: Record<string, unknown> | null };

function Widget({ title, count, href, linkLabel, children, testId }: { title: string; count: number; href?: string; linkLabel?: string; children: React.ReactNode; testId: string }) {
  return (
    <section aria-labelledby={`${testId}-heading`} data-testid={testId} className="flex flex-col rounded-xl border bg-background p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={`${testId}-heading`} className="text-sm font-medium">
          {title}
        </h2>
        <span className="text-2xl font-semibold tracking-tight tabular-nums">{count}</span>
      </div>
      <div className="mt-3 flex-1 text-sm">{children}</div>
      {href && (
        <Link href={href} className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
          {linkLabel ?? "View all"}
          <ChevronRight className="size-3.5" aria-hidden="true" />
        </Link>
      )}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-muted-foreground">{children}</p>;
}

// PRD 8.1 Dashboard.
async function DashboardPageBody({ searchParams }: PageProps<"/admin">) {
  const [staff, params] = await Promise.all([requireStaff(), searchParams]);
  const firstName = staff.displayName.split(/\s+/)[0];
  const supabase = await createClient();

  const now = new Date();
  const in48h = new Date(now.getTime() + 48 * 3_600_000).toISOString();
  const overdue = new Date(now.getTime() - 10 * 60_000).toISOString();
  const today = todayIST();
  const startOfToday = new Date(`${today}T00:00:00+05:30`).toISOString();
  const weekEnd = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(now.getTime() + 7 * 86_400_000));
  const cols = "id, title, slug, updated_at, publish_at, published_at";

  const [ready, scheduled, failed, publishedToday, releasing, needsMovie, brokenSources, activity, profiles, origin] = await Promise.all([
    supabase.from("posts").select(cols, { count: "exact" }).eq("status", "draft").eq("ready_for_review", true).order("updated_at", { ascending: false }).limit(5),
    supabase.from("posts").select(cols, { count: "exact" }).eq("status", "scheduled").gte("publish_at", now.toISOString()).lte("publish_at", in48h).order("publish_at").limit(5),
    supabase.from("posts").select(cols, { count: "exact" }).eq("status", "scheduled").lt("publish_at", overdue).order("publish_at").limit(5),
    supabase.from("posts").select(cols, { count: "exact" }).eq("status", "published").gte("published_at", startOfToday).order("published_at", { ascending: false }).limit(8),
    supabase
      .from("movies")
      .select("id, title, year, release_date_india, status, synopsis_md, trailer_url, credits:movie_credits(count)")
      .gte("release_date_india", today)
      .lte("release_date_india", weekEnd)
      .order("release_date_india")
      .limit(20),
    supabase.from("posts").select("id, title, categories!inner(requires_movie), post_movies(id)").eq("status", "published").eq("categories.requires_movie", true).is("post_movies", null).limit(5),
    supabase.from("source_library").select("id, publisher, last_status", { count: "exact" }).eq("used_by_published", true).not("last_status", "is", null).or("last_status.lt.200,last_status.gt.299").limit(5),
    supabase.from("audit_log").select("id, at, actor_id, actor_kind, action, entity_type, entity_id, summary, diff").order("at", { ascending: false }).limit(15),
    supabase.from("profiles").select("id, display_name"),
    siteOrigin(supabase),
  ]);

  // Phase 2: box office to update, OTT unconfirmed, pending live rows.
  const yesterday = addDays(today, -1);
  const [trackersRes, ottUnconfirmed, pendingBo, pendingReviews, pendingOtt, ottHiddenRes, pendingMood, pendingChart, liveMoodsRes, orphans] = await Promise.all([
    supabase
      .from("movies")
      .select("id, title, year, release_date_india")
      .eq("status", "published")
      .eq("tracker_status", "published")
      .gte("release_date_india", addDays(today, -30))
      .lte("release_date_india", yesterday)
      .order("release_date_india", { ascending: false })
      .limit(50),
    supabase
      .from("ott_releases")
      .select("id, release_date, movies(title), platforms(name)", { count: "exact" })
      .eq("confirmed", false)
      .eq("date_precision", "day")
      .gte("release_date", today)
      .lte("release_date", addDays(today, 7))
      .order("release_date")
      .limit(5),
    supabase.from("box_office_entries").select("id", { count: "exact", head: true }).eq("is_live", false),
    supabase.from("reviews").select("id", { count: "exact", head: true }).eq("is_live", false),
    supabase.from("ott_releases").select("id", { count: "exact", head: true }).eq("is_live", false),
    // Live OTT rows the public site hides because their movie isn't published (public prd N10).
    supabase
      .from("ott_releases")
      .select("id, movie_id, movies!inner(title, year, status)")
      .eq("is_live", true)
      .neq("movies.status", "published")
      .or(`release_date.gte.${addDays(today, -7)},release_date.is.null`)
      .limit(200),
    // Phase 3: mood picks and chart rows waiting to go live, published moods, unused Sanity images.
    supabase.from("mood_items").select("id", { count: "exact", head: true }).eq("is_live", false),
    supabase.from("chart_entries").select("id", { count: "exact", head: true }).eq("is_live", false),
    supabase.from("moods").select("id, name, mood_items(is_live, movies(status))").eq("status", "published"),
    staff.role === "admin" ? supabase.from("sanity_orphans").select("asset_id", { count: "exact", head: true }).is("removed_at", null) : Promise.resolve({ count: 0, error: null }),
  ]);
  type Tracker = { id: string; title: string; year: number; release_date_india: string };
  const trackers = (trackersRes.data ?? []) as Tracker[];
  const lastRow = new Map<string, string>();
  if (trackers.length) {
    const { data } = await supabase.from("box_office_entries").select("movie_id, date").in("movie_id", trackers.map((m) => m.id)).eq("is_live", true).order("date", { ascending: false }).limit(5000);
    for (const r of data ?? []) if (!lastRow.has(r.movie_id as string)) lastRow.set(r.movie_id as string, r.date as string);
  }
  const toUpdate = trackers.filter((m) => (lastRow.get(m.id) ?? "") < yesterday);
  type OttDue = { id: string; release_date: string; movies: { title: string } | null; platforms: { name: string } | null };
  const ottDue = (ottUnconfirmed.data ?? []) as unknown as OttDue[];
  type OttHidden = { id: string; movie_id: string; movies: { title: string; year: number; status: string } };
  const ottHidden = [
    ...((ottHiddenRes.data ?? []) as unknown as OttHidden[])
      .reduce((m, r) => m.set(r.movie_id, { ...r.movies, id: r.movie_id, rows: (m.get(r.movie_id)?.rows ?? 0) + 1 }), new Map<string, { id: string; title: string; year: number; status: string; rows: number }>())
      .values(),
  ];
  const pendingTotal = (pendingBo.count ?? 0) + (pendingReviews.count ?? 0) + (pendingOtt.count ?? 0) + (pendingMood.count ?? 0) + (pendingChart.count ?? 0);
  // Published moods that dropped under 5 picks the public page can show (a movie was unpublished, a pick was taken down).
  type LiveMood = { id: string; name: string; mood_items: { is_live: boolean; movies: { status: string } | null }[] };
  const thinMoods = ((liveMoodsRes.data ?? []) as unknown as LiveMood[])
    .map((m) => ({ id: m.id, name: m.name, shown: m.mood_items.filter((i) => i.is_live && i.movies?.status === "published").length }))
    .filter((m) => m.shown < 5);
  const orphanCount = orphans.count ?? 0;
  // A failed read must not look like a confirmed zero ("All clear", "Nothing waiting").
  const attentionError = [needsMovie, brokenSources, ottHiddenRes, liveMoodsRes, orphans].some((r) => r.error);
  const pendingError = [pendingBo, pendingReviews, pendingOtt, pendingMood, pendingChart].some((r) => r.error);

  const failedRows = (failed.data ?? []) as PostRow[];
  const reasons = new Map<string, string>();
  if (failedRows.length) {
    const { data } = await supabase
      .from("audit_log")
      .select("entity_id, summary")
      .eq("action", "publish_failed")
      .in("entity_id", failedRows.map((p) => p.id))
      .order("at", { ascending: false })
      .limit(50);
    for (const r of data ?? []) if (r.entity_id && !reasons.has(r.entity_id)) reasons.set(r.entity_id, (r.summary ?? "").replace(/^PUBLISH_BLOCKED:\s*/, ""));
  }

  type Releasing = { id: string; title: string; year: number; release_date_india: string; status: string; synopsis_md: string | null; trailer_url: string | null; credits: { count: number }[] };
  const releasingRows = ((releasing.data ?? []) as unknown as Releasing[])
    .map((m) => ({
      ...m,
      missing: [
        !(m.synopsis_md && m.synopsis_md.length >= 40) && "synopsis",
        !m.trailer_url && "trailer",
        !(m.credits[0]?.count ?? 0) && "cast",
        m.status !== "published" && "not published",
      ].filter(Boolean) as string[],
    }))
    .filter((m) => m.missing.length);

  const names = new Map((profiles.data ?? []).map((p) => [p.id as string, p.display_name as string]));
  const anyError = [ready, scheduled, failed, publishedToday, activity].some((r) => r.error) || attentionError || pendingError;

  return (
    <div className="space-y-8">
      {params.password_saved && <NoticeBanner tone="success">Your password is saved.</NoticeBanner>}
      {anyError && <NoticeBanner tone="error">Some dashboard numbers couldn&apos;t load. Reload the page.</NoticeBanner>}

      <PageHeader
        title="Dashboard"
        description={`Welcome back, ${firstName}. This is what needs doing today.`}
        actions={
          staff.role === "admin" ? (
            <Button asChild variant="outline" className="h-9 px-4">
              <Link href="/admin/settings/users">
                <UserPlus aria-hidden="true" />
                Invite user
              </Link>
            </Button>
          ) : undefined
        }
      />

      <section aria-labelledby="quick-heading" className="space-y-3">
        <SectionLabel>
          <span id="quick-heading">Quick actions</span>
        </SectionLabel>
        <div className="flex flex-wrap gap-2">
          <Button asChild className="h-9 px-4">
            <Link href="/admin/posts/new" data-testid="quick-new-post">
              <Plus aria-hidden="true" />
              New post
            </Link>
          </Button>
          <Button asChild variant="outline" className="h-9 px-4">
            <Link href="/admin/movies/new" data-testid="quick-new-movie">
              <Plus aria-hidden="true" />
              New movie
            </Link>
          </Button>
          <Button asChild variant="outline" className="h-9 px-4">
            <Link href="/admin/box-office" data-testid="quick-box-office">
              <Plus aria-hidden="true" />
              Add box office figure
            </Link>
          </Button>
          <Button asChild variant="outline" className="h-9 px-4">
            <Link href="/admin/ott/new" data-testid="quick-new-ott">
              <Plus aria-hidden="true" />
              Add OTT release
            </Link>
          </Button>
        </div>
      </section>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <SectionLabel>Today</SectionLabel>
          <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
            <Widget title="Ready for review" count={ready.count ?? 0} href="/admin/posts?status=draft&ready=1" testId="widget-ready">
              {(ready.data ?? []).length === 0 ? (
                <Empty>Nothing waiting.</Empty>
              ) : (
                <ul className="space-y-2">
                  {(ready.data as PostRow[]).map((p) => (
                    <li key={p.id}>
                      <span className="line-clamp-2 font-medium">{p.title}</span>
                      <span className="flex gap-3 text-xs">
                        <a href={`/admin/posts/${p.id}/preview`} target="_blank" rel="noopener" className="underline underline-offset-4" aria-label={`Preview: ${p.title}`}>
                          Preview
                        </a>
                        <Link href={`/admin/posts/${p.id}`} className="underline underline-offset-4" aria-label={`Edit: ${p.title}`}>
                          Edit
                        </Link>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Widget>

            <Widget title="Scheduled (next 48 hours)" count={scheduled.count ?? 0} href="/admin/posts?status=scheduled" testId="widget-scheduled">
              {(scheduled.data ?? []).length === 0 ? (
                <Empty>Nothing scheduled.</Empty>
              ) : (
                <ul className="space-y-2">
                  {(scheduled.data as PostRow[]).map((p) => (
                    <li key={p.id}>
                      <Link href={`/admin/posts/${p.id}`} className="line-clamp-2 font-medium underline-offset-4 hover:underline">
                        {p.title}
                      </Link>
                      <span className="text-xs text-muted-foreground">{formatIST(p.publish_at)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Widget>

            <Widget title="Scheduled, failed checks" count={failed.count ?? 0} testId="widget-failed">
              {failedRows.length === 0 ? (
                <Empty>No overdue scheduled posts.</Empty>
              ) : (
                <ul className="space-y-2">
                  {failedRows.map((p) => (
                    <li key={p.id}>
                      <Link href={`/admin/posts/${p.id}`} className="line-clamp-2 font-medium text-destructive underline-offset-4 hover:underline">
                        {p.title}
                      </Link>
                      <span className="block text-xs text-muted-foreground">
                        Due {formatIST(p.publish_at)}
                        {reasons.get(p.id) ? ` · ${reasons.get(p.id)}` : " · waiting for the next run"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Widget>

            <Widget title="Published today" count={publishedToday.count ?? 0} href="/admin/posts?status=published&sort=published_desc" testId="widget-published-today">
              {(publishedToday.data ?? []).length === 0 ? (
                <Empty>Nothing published yet today.</Empty>
              ) : (
                <ul className="space-y-2">
                  {(publishedToday.data as PostRow[]).map((p) => (
                    <li key={p.id}>
                      <a href={`${origin}${publicPath("posts", p.slug)}`} target="_blank" rel="noopener noreferrer" className="line-clamp-2 font-medium underline-offset-4 hover:underline">
                        {p.title}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </Widget>

            <Widget title="Releasing this week" count={releasingRows.length} href={`/admin/movies?from=${today}&to=${weekEnd}`} testId="widget-releasing">
              {releasingRows.length === 0 ? (
                <Empty>No release this week is missing anything.</Empty>
              ) : (
                <ul className="space-y-2">
                  {releasingRows.slice(0, 5).map((m) => (
                    <li key={m.id}>
                      <Link href={`/admin/movies/${m.id}`} className="font-medium underline-offset-4 hover:underline">
                        {m.title} ({m.year})
                      </Link>
                      <span className="block text-xs text-muted-foreground">Missing: {m.missing.join(", ")}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Widget>

            <Widget title="Needs attention" count={(needsMovie.data?.length ?? 0) + (brokenSources.count ?? 0) + ottHidden.length + thinMoods.length + (orphanCount ? 1 : 0)} testId="widget-attention">
              {attentionError && <p className="mb-2 text-destructive">Some checks couldn&apos;t load, so this list may be incomplete.</p>}
              {(needsMovie.data ?? []).length === 0 && (brokenSources.data ?? []).length === 0 && ottHidden.length === 0 && thinMoods.length === 0 && orphanCount === 0 ? (
                attentionError ? null : <Empty>All clear.</Empty>
              ) : (
                <ul className="space-y-2">
                  {(needsMovie.data ?? []).map((p) => (
                    <li key={p.id}>
                      <Link href={`/admin/posts/${p.id}`} className="font-medium underline-offset-4 hover:underline">
                        {p.title}
                      </Link>
                      <span className="block text-xs text-muted-foreground">Live, but no linked movie</span>
                    </li>
                  ))}
                  {(brokenSources.data ?? []).map((s) => (
                    <li key={s.id}>
                      <Link href={`/admin/sources/${s.id}`} className="font-medium underline-offset-4 hover:underline">
                        {s.publisher}
                      </Link>
                      <span className="block text-xs text-muted-foreground">Source link: {linkStatusText(s.last_status)}. Used on a published page.</span>
                    </li>
                  ))}
                  {(brokenSources.count ?? 0) > (brokenSources.data ?? []).length && (
                    <li>
                      <Link href="/admin/sources?broken=1" className="text-xs font-medium underline-offset-4 hover:underline">
                        All {brokenSources.count} sources with link problems
                      </Link>
                    </li>
                  )}
                  {thinMoods.map((m) => (
                    <li key={m.id}>
                      <Link href={`/admin/moods/${m.id}`} className="font-medium underline-offset-4 hover:underline">
                        {m.name}
                      </Link>
                      <span className="block text-xs text-muted-foreground">Published mood showing {m.shown} of the 5 picks it needs</span>
                    </li>
                  ))}
                  {orphanCount > 0 && (
                    <li>
                      <Link href="/admin/media/unused" className="font-medium underline-offset-4 hover:underline">
                        Unused Sanity images
                      </Link>
                      <span className="block text-xs text-muted-foreground">{orphanCount} image {orphanCount === 1 ? "file has" : "files have"} no media library row</span>
                    </li>
                  )}
                  {ottHidden.slice(0, 5).map((m) => (
                    <li key={m.id}>
                      <Link href={`/admin/movies/${m.id}`} className="font-medium underline-offset-4 hover:underline">
                        {m.title} ({m.year})
                      </Link>
                      <span className="block text-xs text-muted-foreground">
                        {m.rows} live OTT {m.rows === 1 ? "release is" : "releases are"} hidden: the movie page is {m.status === "draft" ? "still a draft" : `${m.status}, not published`}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Widget>

            <Widget title="Box office to update" count={toUpdate.length} href="/admin/box-office" linkLabel="All trackers" testId="widget-box-office">
              {toUpdate.length === 0 ? (
                <Empty>Every live tracker has yesterday&apos;s figures.</Empty>
              ) : (
                <ul className="space-y-2">
                  {toUpdate.slice(0, 5).map((m) => (
                    <li key={m.id}>
                      <Link href={`/admin/movies/${m.id}/box-office`} className="font-medium underline-offset-4 hover:underline">
                        {m.title} ({m.year})
                      </Link>
                      <span className="block text-xs text-muted-foreground">Last live figure: {shortDate(lastRow.get(m.id) ?? null)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Widget>

            <Widget title="OTT unconfirmed (next 7 days)" count={ottUnconfirmed.count ?? 0} href="/admin/ott?confirmed=0" linkLabel="This week's list" testId="widget-ott-unconfirmed">
              {ottDue.length === 0 ? (
                <Empty>Everything coming up is confirmed.</Empty>
              ) : (
                <ul className="space-y-2">
                  {ottDue.map((o) => (
                    <li key={o.id}>
                      <Link href={`/admin/ott/${o.id}`} className="font-medium underline-offset-4 hover:underline">
                        {o.movies?.title ?? "Untitled"}
                      </Link>
                      <span className="block text-xs text-muted-foreground">
                        {o.platforms?.name} · {dayLabel(o.release_date)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Widget>

            <Widget title="Pending live rows" count={pendingTotal} testId="widget-pending-rows">
              {pendingError && <p className="mb-2 text-destructive">Some counts couldn&apos;t load.</p>}
              {pendingTotal === 0 ? (
                pendingError ? null : <Empty>Nothing waiting to go live.</Empty>
              ) : (
                <ul className="space-y-1">
                  <li>
                    <Link href="/admin/box-office?status=pending" className="underline-offset-4 hover:underline">Box office figures</Link>: {pendingBo.count ?? 0}
                  </li>
                  <li>
                    <Link href="/admin/reviews?status=pending" className="underline-offset-4 hover:underline">Review lines</Link>: {pendingReviews.count ?? 0}
                  </li>
                  <li>
                    <Link href="/admin/ott" className="underline-offset-4 hover:underline">OTT releases</Link>: {pendingOtt.count ?? 0}
                  </li>
                  <li>
                    <Link href="/admin/moods" className="underline-offset-4 hover:underline">Mood picks</Link>: {pendingMood.count ?? 0}
                  </li>
                  <li>
                    <Link href="/admin/songs#weeks" className="underline-offset-4 hover:underline">Chart rows</Link>: {pendingChart.count ?? 0}
                  </li>
                </ul>
              )}
            </Widget>
          </div>
        </div>

        <aside aria-labelledby="activity-heading" className="space-y-4 xl:border-l xl:pl-8">
          <SectionLabel>
            <span id="activity-heading">Recent activity</span>
          </SectionLabel>
          {(activity.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No activity yet.</p>
          ) : (
            <ol className="space-y-3 text-sm">
              {((activity.data ?? []) as Audit[]).map((a) => {
                const href = entityHref(a.entity_type, a.entity_id, a.diff, a.action);
                const who = a.actor_kind === "system" ? "System" : a.actor_kind === "api_key" ? "API key" : (a.actor_id && names.get(a.actor_id)) || "Someone";
                const what = `${a.action} · ${ENTITY_LABEL[a.entity_type] ?? a.entity_type}`;
                return (
                  <li key={a.id}>
                    <p>
                      <span className="font-medium">{who}</span> <span className="text-muted-foreground">{what}</span>
                      {href && (
                        <>
                          {" "}
                          <Link href={href} className="underline underline-offset-4">
                            Open
                          </Link>
                        </>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">{formatIST(a.at)}</p>
                  </li>
                );
              })}
            </ol>
          )}
          <Link href="/admin/audit" className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
            Full audit log
            <ChevronRight className="size-3.5" aria-hidden="true" />
          </Link>
        </aside>
      </div>
    </div>
  );
}

// Static frame first; the session and database reads stream in inside
// <Suspense> (Next 16 instant navigations: no uncached data outside a boundary).
export default function DashboardPage(props: PageProps<"/admin">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DashboardPageBody {...props} />
    </Suspense>
  );
}
