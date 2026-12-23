/** Placeholder while a page's data streams in (inside <Suspense>). */
export function PageSkeleton({ withHeader = true }: { withHeader?: boolean }) {
  return (
    <div role="status" className="space-y-6">
      <span className="sr-only">Loading…</span>
      {withHeader && (
        <>
          <div className="h-8 w-48 animate-pulse rounded-md bg-muted" />
          <div className="h-4 w-80 max-w-full animate-pulse rounded bg-muted" />
        </>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="h-32 animate-pulse rounded-xl bg-muted" />
        <div className="h-32 animate-pulse rounded-xl bg-muted" />
      </div>
    </div>
  );
}
