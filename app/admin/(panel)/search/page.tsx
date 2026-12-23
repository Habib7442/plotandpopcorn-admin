import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { likeTerm, param } from "@/lib/admin/list";
import { PageHeader } from "@/components/admin/PageHeader";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { NoticeBanner } from "@/components/admin/StatusBanner";
import { StatusBadge } from "@/components/admin/editor/EditorBits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const metadata: Metadata = { title: "Search" };

type Hit = { entity_type: "post" | "movie" | "person"; id: string; title: string; slug: string; status: string; score: number };

const GROUPS = [
  { type: "post", label: "Posts", href: "/admin/posts/" },
  { type: "movie", label: "Movies & series", href: "/admin/movies/" },
  { type: "person", label: "People", href: "/admin/people/" },
] as const;

// Global search (PRD Phase 1): posts, movies and people by partial title, plus sources.
async function SearchBody({ searchParams }: PageProps<"/admin/search">) {
  await requireStaff();
  const sp = await searchParams;
  const q = param(sp, "q").slice(0, 100);

  let hits: Hit[] = [];
  let sources: { id: string; publisher: string; url: string }[] = [];
  let failed = false;
  if (q) {
    const supabase = await createClient();
    const term = likeTerm(q);
    const [res, src] = await Promise.all([
      supabase.rpc("admin_search", { p_q: q, p_limit: 15 }),
      supabase.from("sources").select("id, publisher, url").or(`publisher.ilike."%${term}%",url.ilike."%${term}%",page_title.ilike."%${term}%"`).limit(10),
    ]);
    failed = Boolean(res.error || src.error);
    hits = (res.data ?? []) as Hit[];
    sources = (src.data ?? []) as typeof sources;
  }

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title={q ? `Search: ${q}` : "Search"} description="Finds posts, movies and people by part of the title, name or slug." />
      <form action="/admin/search" method="get" role="search" className="flex flex-wrap items-end gap-2">
        <div className="min-w-60 flex-1">
          <Label htmlFor="search-q" className="mb-1.5">
            Search for
          </Label>
          <Input id="search-q" name="q" type="search" defaultValue={q} className="h-9 bg-background" />
        </div>
        <Button type="submit" className="h-9 px-4">
          Search
        </Button>
      </form>

      {failed && <NoticeBanner tone="error">Search didn&apos;t finish. Try again.</NoticeBanner>}
      {q && !failed && hits.length === 0 && sources.length === 0 && <NoticeBanner tone="info">Nothing matches &quot;{q}&quot;.</NoticeBanner>}

      {GROUPS.map((g) => {
        const list = hits.filter((h) => h.entity_type === g.type);
        if (!list.length) return null;
        return (
          <section key={g.type} aria-labelledby={`${g.type}-heading`} className="space-y-2">
            <h2 id={`${g.type}-heading`} className="text-base font-semibold">
              {g.label} ({list.length})
            </h2>
            <ul className="divide-y rounded-xl border">
              {list.map((h) => (
                <li key={h.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                  <span className="min-w-0 flex-1 text-sm">
                    <Link href={`${g.href}${h.id}`} className="font-medium underline-offset-4 hover:underline">
                      {h.title}
                    </Link>
                    <span className="ml-2 font-mono text-xs text-muted-foreground">{h.slug}</span>
                  </span>
                  <StatusBadge status={h.status} />
                  <Link href={`${g.href}${h.id}`} className="text-sm font-medium underline-offset-4 hover:underline" aria-label={`Edit: ${h.title}`}>
                    Edit
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      {sources.length > 0 && (
        <section aria-labelledby="sources-heading" className="space-y-2">
          <h2 id="sources-heading" className="text-base font-semibold">
            Sources ({sources.length})
          </h2>
          <ul className="divide-y rounded-xl border">
            {sources.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
                <span className="min-w-0 flex-1">
                  <Link href={`/admin/sources/${s.id}`} className="font-medium underline-offset-4 hover:underline">
                    {s.publisher}
                  </Link>
                  <span className="ml-2 break-all text-xs text-muted-foreground">{s.url}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export default function SearchPage(props: PageProps<"/admin/search">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SearchBody {...props} />
    </Suspense>
  );
}
