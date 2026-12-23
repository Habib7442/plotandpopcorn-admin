import Link from "next/link";
import { Button } from "@/components/ui/button";

/**
 * Filters as a GET form, so every filter lives in the URL (rule A12).
 * Children are labelled native fields; the buttons are fixed text.
 */
export function FilterBar({ action, children, hasFilters }: { action: string; children: React.ReactNode; hasFilters: boolean }) {
  return (
    <form method="get" action={action} role="search" aria-label="Filters" className="rounded-xl border bg-muted/30 p-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{children}</div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button type="submit" variant="outline" className="h-8 px-3">
          Apply filters
        </Button>
        {hasFilters && (
          <Button asChild variant="ghost" className="h-8 px-3">
            <Link href={action}>Clear filters</Link>
          </Button>
        )}
      </div>
    </form>
  );
}

/** Compact labelled field for filter bars (server-rendered, no counters). */
export function FilterInput({ label, name, defaultValue, placeholder }: { label: string; name: string; defaultValue: string; placeholder?: string }) {
  return (
    <div>
      <label htmlFor={`filter-${name}`} className="mb-1 block text-xs font-medium text-muted-foreground">
        {label}
      </label>
      <input
        id={`filter-${name}`}
        name={name}
        type="search"
        defaultValue={defaultValue}
        placeholder={placeholder}
        className="h-8 w-full rounded-md border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      />
    </div>
  );
}

export function FilterSelect({
  label,
  name,
  defaultValue,
  options,
}: {
  label: string;
  name: string;
  defaultValue: string;
  options: { value: string; label: string }[];
}) {
  return (
    <div>
      <label htmlFor={`filter-${name}`} className="mb-1 block text-xs font-medium text-muted-foreground">
        {label}
      </label>
      <select
        id={`filter-${name}`}
        name={name}
        defaultValue={defaultValue}
        className="h-8 w-full rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <option value="">Any</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}
