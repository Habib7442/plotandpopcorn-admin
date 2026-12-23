import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { likeTerm, pageFrom, PAGE_SIZE, param, rangeFor } from "@/lib/admin/list";
import { publicPath, siteOrigin } from "@/lib/admin/editor";
import { SLUG_RE } from "@/lib/admin/slug";
import { formatIST, isIsoDate } from "@/lib/format";
import * as t from "@/lib/admin/table";
import { PageHeader } from "@/components/admin/PageHeader";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import { FilterBar, FilterInput, FilterSelect } from "@/components/admin/FilterBar";
import { Pagination } from "@/components/admin/Pagination";
import { NoticeBanner } from "@/components/admin/StatusBanner";
import { StatusBadge } from "@/components/admin/editor/EditorBits";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Posts" };

const STATUSES = [
  { value: "draft", label: "Draft" },
  { value: "scheduled", label: "Scheduled" },
  { value: "published", label: "Published" },
  { value: "archived", label: "Archived" },
];
const YES_NO = [
  { value: "1", label: "Yes" },
  { value: "0", label: "No" },
];
const SORTS = [
  { value: "updated_desc", label: "Last changed" },
  { value: "published_desc", label: "Newest published" },
  { value: "title_asc", label: "Title A–Z" },
];

type Row = {
  id: string;
  title: string;
  slug: string;
  status: string;
  featured: boolean;
  ready_for_review: boolean;
  updated_at: string;
  published_at: string | null;
  publish_at: string | null;
  author_name: string;
  categories: { name: string } | null;
  linked: { is_primary: boolean; movies: { title: string; year: number } | null }[];
};

// PRD 8.2 Posts list
async function PostsPageBody({ searchParams }: PageProps<"/admin/posts">) {
  await requireStaff();
  const sp = await searchParams;
  const q = param(sp, "q");
  const status = param(sp, "status");
  const category = param(sp, "category");
  const featured = param(sp, "featured");
  const ready = param(sp, "ready");
  const movie = param(sp, "movie").toLowerCase();
  const from = param(sp, "from");
  const to = param(sp, "to");
  const author = param(sp, "author");
  const sort = SORTS.some((s) => s.value === param(sp, "sort")) ? param(sp, "sort") : "updated_desc";
  const page = pageFrom(sp);

  const supabase = await createClient();
  const { data: categories } = await supabase.from("categories").select("id, name, slug").order("sort_order");

  let movieId: string | null = null;
  let movieMissing = false;
  if (movie) {
    const { data: m } = SLUG_RE.test(movie) ? await supabase.from("movies").select("id").eq("slug", movie).maybeSingle() : { data: null };
    movieId = (m?.id as string | undefined) ?? null;
    movieMissing = !movieId;
  }

  const select =
    "id, title, slug, status, featured, ready_for_review, updated_at, published_at, publish_at, author_name, categories(name), linked:post_movies(is_primary, movies(title, year))" +
    (movieId ? ", pmf:post_movies!inner(movie_id)" : "");
  let query = supabase.from("posts").select(select, { count: "exact" });
  if (q) {
    const term = likeTerm(q);
    query = query.or(`title.ilike."%${term}%",slug.ilike."%${term}%"`);
  }
  if (STATUSES.some((s) => s.value === status)) query = query.eq("status", status);
  const cat = (categories ?? []).find((c) => c.slug === category || c.id === category);
  if (cat) query = query.eq("category_id", cat.id);
  if (featured === "1" || featured === "0") query = query.eq("featured", featured === "1");
  if (ready === "1" || ready === "0") query = query.eq("ready_for_review", ready === "1");
  if (movieId) query = query.eq("pmf.movie_id", movieId);
  const dateCol = status === "published" || sort === "published_desc" ? "published_at" : "updated_at";
  if (isIsoDate(from)) query = query.gte(dateCol, `${from}T00:00:00+05:30`);
  if (isIsoDate(to)) query = query.lte(dateCol, `${to}T23:59:59.999+05:30`);
  if (author) query = query.ilike("author_name", `%${likeTerm(author)}%`);

  if (sort === "published_desc") query = query.order("published_at", { ascending: false, nullsFirst: false });
  else if (sort === "title_asc") query = query.order("title");
  else query = query.order("updated_at", { ascending: false });

  const [rFrom, rTo] = rangeFor(page);
  const { data, count, error } = movieMissing ? { data: [], count: 0, error: null } : await query.range(rFrom, rTo);
  const rows = (data ?? []) as unknown as Row[];
  const total = count ?? 0;
  const origin = await siteOrigin(supabase);
  const hasFilters = Boolean(q || status || category || featured || ready || movie || from || to || author || param(sp, "sort"));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Posts"
        description="News, box office, OTT, trailers and explainers."
        actions={
          <Button asChild className="h-9 px-4">
            <Link href="/admin/posts/new" data-testid="new-post">
              <Plus className="size-4" aria-hidden="true" />
              New post
            </Link>
          </Button>
        }
      />
      {param(sp, "deleted") === "1" && <NoticeBanner tone="success">Post deleted.</NoticeBanner>}

      <FilterBar action="/admin/posts" hasFilters={hasFilters}>
        <FilterInput label="Search" name="q" defaultValue={q} placeholder="Title or slug" />
        <FilterSelect label="Status" name="status" defaultValue={status} options={STATUSES} />
        <FilterSelect label="Category" name="category" defaultValue={cat?.slug ?? category} options={(categories ?? []).map((c) => ({ value: c.slug, label: c.name }))} />
        <FilterSelect label="Featured" name="featured" defaultValue={featured} options={YES_NO} />
        <FilterSelect label="Ready for review" name="ready" defaultValue={ready} options={YES_NO} />
        <FilterInput label="Movie (slug)" name="movie" defaultValue={movie} placeholder="king-2026" />
        <FilterInput label="From" name="from" defaultValue={from} placeholder="YYYY-MM-DD" />
        <FilterInput label="To" name="to" defaultValue={to} placeholder="YYYY-MM-DD" />
        <FilterInput label="Author" name="author" defaultValue={author} />
        <FilterSelect label="Sort" name="sort" defaultValue={param(sp, "sort")} options={SORTS} />
      </FilterBar>

      {movieMissing && <NoticeBanner tone="info">No movie has the slug &quot;{movie}&quot;.</NoticeBanner>}
      {error && <NoticeBanner tone="error">Couldn&apos;t load posts. Reload the page.</NoticeBanner>}

      <p className="text-xs text-muted-foreground" role="status">
        {total} {total === 1 ? "post" : "posts"}
        {total > PAGE_SIZE && ` · page ${page} of ${Math.ceil(total / PAGE_SIZE)}`}
        {(from || to) && ` · dates filter ${dateCol === "published_at" ? "the published date" : "the last-changed date"}`}
      </p>

      <div className={t.tableWrap}>
        <table className={t.table}>
          <thead className={t.thead}>
            <tr>
              <th scope="col" className={t.th}>Title</th>
              <th scope="col" className={t.th}>Status</th>
              <th scope="col" className={t.th}>Category</th>
              <th scope="col" className={t.th}>Linked movies</th>
              <th scope="col" className={t.th}>Featured</th>
              <th scope="col" className={t.th}>Ready</th>
              <th scope="col" className={t.th}>Updated</th>
              <th scope="col" className={t.th}>Published</th>
              <th scope="col" className={t.th}>Author</th>
              <th scope="col" className={t.th}>Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((p) => {
              const movies = [...p.linked].sort((a, b) => Number(b.is_primary) - Number(a.is_primary));
              return (
                <tr key={p.id} className={t.tr}>
                  <td className={`${t.tdTitle} max-w-xs font-medium`}>
                    <Link href={`/admin/posts/${p.id}`} className="line-clamp-2 underline-offset-4 hover:underline">
                      {p.title}
                    </Link>
                  </td>
                  <td data-label="Status" className={t.td}>
                    <StatusBadge status={p.status} />
                    {p.status === "scheduled" && p.publish_at && <span className="mt-0.5 block text-xs text-muted-foreground">{formatIST(p.publish_at)}</span>}
                  </td>
                  <td data-label="Category" className={t.td}>{p.categories?.name ?? "—"}</td>
                  <td data-label="Linked movies" className={`${t.td} max-w-[14rem]`}>
                    {movies.length ? movies.map((m) => (m.movies ? `${m.movies.title} (${m.movies.year})` : "")).filter(Boolean).join(", ") : <span className="text-muted-foreground">—</span>}
                  </td>
                  <td data-label="Featured" className={t.td}>{p.featured ? "Yes" : "No"}</td>
                  <td data-label="Ready" className={t.td}>{p.ready_for_review ? "Yes" : "No"}</td>
                  <td data-label="Updated" className={`${t.td} md:whitespace-nowrap`}>{formatIST(p.updated_at)}</td>
                  <td data-label="Published" className={`${t.td} md:whitespace-nowrap`}>{formatIST(p.published_at)}</td>
                  <td data-label="Author" className={t.td}>{p.author_name}</td>
                  <td className={t.tdActions}>
                    <span className="flex flex-wrap gap-x-3 gap-y-1">
                      <Link href={`/admin/posts/${p.id}`} className={t.rowLink} aria-label={`Edit post: ${p.title}`}>
                        Edit
                      </Link>
                      {p.status !== "published" && p.status !== "archived" && (
                        <a href={`/admin/posts/${p.id}/preview`} target="_blank" rel="noopener" className={t.rowLink} aria-label={`Preview: ${p.title}`}>
                          Preview
                        </a>
                      )}
                      {p.status === "published" && (
                        <a href={`${origin}${publicPath("posts", p.slug)}`} target="_blank" rel="noopener noreferrer" className={t.rowLink} aria-label={`View live: ${p.title}`}>
                          View live
                        </a>
                      )}
                    </span>
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && !error && (
              <tr>
                <td colSpan={10} className="px-4 py-10 text-center text-muted-foreground">
                  No posts match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Pagination base="/admin/posts" searchParams={sp} page={page} total={total} pageSize={PAGE_SIZE} />
    </div>
  );
}

export default function PostsPage(props: PageProps<"/admin/posts">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PostsPageBody {...props} />
    </Suspense>
  );
}
