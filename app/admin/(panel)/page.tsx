import { Suspense } from "react";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import type { Metadata } from "next";
import Link from "next/link";
import { Check, ChevronRight, Circle, UserPlus } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { NoticeBanner } from "@/components/admin/StatusBanner";
import { PageHeader, SectionLabel } from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Dashboard" };

// PRD 8.1 widgets. They show real numbers once the content they summarise
// exists; until then each card says which phase brings it.
const WIDGETS = [
  { label: "Ready for review", note: "Drafts waiting for Habib's yes", phase: 1 },
  { label: "Scheduled", note: "Going live in the next 48 hours", phase: 1 },
  { label: "Published today", note: "Today's live posts", phase: 1 },
  { label: "Box office to update", note: "Trackers missing yesterday's figures", phase: 2 },
  { label: "Releasing this week", note: "Movie pages with missing fields", phase: 2 },
  { label: "OTT unconfirmed", note: "Next 7 days, not confirmed by the platform", phase: 2 },
];

const PHASES = [
  { n: 0, title: "Foundation", detail: "Sign-in, users, database, layout", done: true },
  { n: 1, title: "Core publishing", detail: "Posts, movies, people, sources, media" },
  { n: 2, title: "Release coverage", detail: "Box office, reviews, OTT, calendar" },
  { n: 3, title: "Discovery and trust", detail: "Moods, songs, homepage, corrections" },
];

async function DashboardPageBody({ searchParams }: PageProps<"/admin">) {
  const [staff, params] = await Promise.all([requireStaff(), searchParams]);
  const firstName = staff.displayName.split(/\s+/)[0];

  return (
    <div className="space-y-8">
      {params.password_saved && <NoticeBanner tone="success">Your password is saved.</NoticeBanner>}

      <PageHeader
        title="Dashboard"
        description={`Welcome back, ${firstName}. This is what needs doing today.`}
        actions={
          staff.role === "admin" ? (
            <Button asChild className="h-9 px-4">
              <Link href="/admin/settings/users">
                <UserPlus aria-hidden="true" />
                Invite user
              </Link>
            </Button>
          ) : undefined
        }
      />

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section aria-labelledby="today-heading" className="space-y-4">
          <SectionLabel>
            <span id="today-heading">Today</span>
          </SectionLabel>
          <ul className="grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2 2xl:grid-cols-3">
            {WIDGETS.map((w) => (
              <li key={w.label} className="bg-background p-5">
                <p className="text-sm font-medium">{w.label}</p>
                <p className="mt-3 text-3xl font-semibold tracking-tight text-muted-foreground/50" aria-hidden="true">
                  —
                </p>
                <p className="mt-2 text-xs text-muted-foreground">{w.note}</p>
                <p className="mt-3 inline-flex rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                  Arrives in Phase {w.phase}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <aside className="space-y-8 xl:border-l xl:pl-8">
          <section aria-labelledby="build-heading" className="space-y-4">
            <SectionLabel>
              <span id="build-heading">Build progress</span>
            </SectionLabel>
            <ol className="space-y-3">
              {PHASES.map((p) => (
                <li key={p.n} className="flex gap-3">
                  {p.done ? (
                    <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-success text-white">
                      <Check className="size-3" aria-hidden="true" />
                    </span>
                  ) : (
                    <Circle className="mt-0.5 size-5 shrink-0 text-border" aria-hidden="true" />
                  )}
                  <div>
                    <p className="text-sm font-medium">
                      Phase {p.n}: {p.title}
                      <span className="sr-only">{p.done ? " (done)" : " (not started)"}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">{p.detail}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          {staff.role === "admin" && (
            <section aria-labelledby="available-heading" className="space-y-3 border-t pt-8">
              <SectionLabel>
                <span id="available-heading">Available now</span>
              </SectionLabel>
              <Link
                href="/admin/settings/users"
                className="flex items-center justify-between rounded-lg border px-4 py-3 text-sm hover:bg-muted"
              >
                <span>
                  <span className="block font-medium">Users</span>
                  <span className="text-xs text-muted-foreground">Invite editors, change roles, deactivate</span>
                </span>
                <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
              </Link>
            </section>
          )}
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
