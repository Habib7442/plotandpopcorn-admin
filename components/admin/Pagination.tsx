import Link from "next/link";
import { listHref, type SearchParams } from "@/lib/admin/list";

/** Numbered pagination with ?page=N links (rule A12). Server component. */
export function Pagination({
  base,
  searchParams,
  page,
  total,
  pageSize,
}: {
  base: string;
  searchParams: SearchParams;
  page: number;
  total: number;
  pageSize: number;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;

  // 1 … 4 5 [6] 7 8 … 20
  const shown = new Set([1, pages, page - 2, page - 1, page, page + 1, page + 2].filter((n) => n >= 1 && n <= pages));
  const list = [...shown].sort((a, b) => a - b);

  const linkCls = "inline-flex h-8 min-w-8 items-center justify-center rounded-md border px-2.5 text-sm hover:bg-muted";
  return (
    <nav aria-label="Pagination" className="flex flex-wrap items-center gap-1.5">
      {page > 1 && (
        <Link className={linkCls} href={listHref(base, searchParams, { page: page - 1 === 1 ? null : page - 1 })}>
          Previous
        </Link>
      )}
      {list.map((n, i) => (
        <span key={n} className="contents">
          {i > 0 && n - list[i - 1] > 1 && <span className="px-1 text-muted-foreground">…</span>}
          {n === page ? (
            <span aria-current="page" className={`${linkCls} border-primary bg-primary text-primary-foreground hover:bg-primary`}>
              {n}
            </span>
          ) : (
            <Link className={linkCls} href={listHref(base, searchParams, { page: n === 1 ? null : n })} aria-label={`Page ${n}`}>
              {n}
            </Link>
          )}
        </span>
      ))}
      {page < pages && (
        <Link className={linkCls} href={listHref(base, searchParams, { page: page + 1 })}>
          Next
        </Link>
      )}
    </nav>
  );
}
