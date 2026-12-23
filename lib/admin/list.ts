// Lists: numbered pagination and filters in the URL (PRD rule A12).

export const PAGE_SIZE = 25;

export type SearchParams = Record<string, string | string[] | undefined>;

/** First value of a search param, trimmed; "" when missing. */
export function param(sp: SearchParams, key: string): string {
  const v = sp[key];
  return (Array.isArray(v) ? v[0] : v ?? "").trim();
}

export function pageFrom(sp: SearchParams): number {
  const n = Number.parseInt(param(sp, "page"), 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 10_000) : 1;
}

/** Inclusive row range for Supabase's .range(). */
export function rangeFor(page: number, size = PAGE_SIZE): [number, number] {
  const from = (page - 1) * size;
  return [from, from + size - 1];
}

/** Builds a list URL that keeps the current filters and changes some of them. */
export function listHref(base: string, sp: SearchParams, changes: Record<string, string | number | null>): string {
  const out = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    const value = Array.isArray(v) ? v[0] : v;
    if (value) out.set(k, value);
  }
  for (const [k, v] of Object.entries(changes)) {
    if (v === null || v === "") out.delete(k);
    else out.set(k, String(v));
  }
  const qs = out.toString();
  return qs ? `${base}?${qs}` : base;
}

/** Escapes % and _ for an ILIKE pattern, and drops characters PostgREST's or() syntax treats specially. */
export function likeTerm(q: string): string {
  // Cut to length first, so the cut can't split an escape sequence.
  return q.replace(/[,()*"\\]/g, " ").trim().slice(0, 100).replace(/[%_]/g, (c) => `\\${c}`);
}
