// Phase 2 (release coverage): labels for the enums, and IST week/month helpers.
// Dates are plain YYYY-MM-DD strings; arithmetic is done in UTC on those dates,
// so the server's time zone never shifts a day.

export const BO_REGIONS = [
  { value: "india", label: "India" },
  { value: "overseas", label: "Overseas" },
  { value: "worldwide", label: "Worldwide" },
] as const;

export const BO_METRICS = [
  { value: "net", label: "Net" },
  { value: "gross", label: "Gross" },
] as const;

export const BO_LANGUAGES = [
  { value: "all", label: "All languages" },
  { value: "hindi", label: "Hindi" },
  { value: "telugu", label: "Telugu" },
  { value: "tamil", label: "Tamil" },
  { value: "malayalam", label: "Malayalam" },
  { value: "kannada", label: "Kannada" },
  { value: "other", label: "Other" },
] as const;

export const BO_UNITS = [
  { value: "inr_crore", label: "₹ crore" },
  { value: "usd_million", label: "US$ million" },
] as const;

export const BO_KINDS = [
  { value: "estimate", label: "Estimate (independent tracker)" },
  { value: "makers_claim", label: "Makers' claim (official)" },
] as const;

export const KIND_BADGE: Record<string, string> = { estimate: "Estimate", makers_claim: "Makers' claim" };

export const OTT_TYPES = [
  { value: "film_premiere", label: "Film premiere" },
  { value: "film_after_theatres", label: "Film after theatres" },
  { value: "new_series", label: "New series" },
  { value: "new_season", label: "New season" },
  { value: "documentary", label: "Documentary" },
  { value: "special", label: "Special" },
] as const;

export const OTT_PRECISIONS = [
  { value: "day", label: "Exact day" },
  { value: "month", label: "Month" },
  { value: "tba", label: "To be announced" },
] as const;

export const SENTIMENTS = [
  { value: "positive", label: "Positive" },
  { value: "mixed", label: "Mixed" },
  { value: "negative", label: "Negative" },
] as const;

export const RATING_SCALES = [
  { value: "", label: "No score" },
  { value: "5", label: "5" },
  { value: "10", label: "10" },
  { value: "100", label: "100" },
] as const;

/** Languages offered for OTT releases (stored as lower-case names). */
export const OTT_LANGUAGES = ["hindi", "english", "tamil", "telugu", "malayalam", "kannada", "bengali", "marathi", "punjabi", "gujarati", "korean", "japanese", "spanish", "other"] as const;

export function labelOf(list: readonly { value: string; label: string }[], value: string | null | undefined): string {
  return list.find((o) => o.value === value)?.label ?? value ?? "";
}

export const valuesOf = <T extends readonly { value: string }[]>(list: T) => list.map((o) => o.value) as [T[number]["value"], ...T[number]["value"][]];

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function toUtc(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}
function fromUtc(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function isDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const d = toUtc(value);
  return !Number.isNaN(d.getTime()) && fromUtc(d) === value;
}

export function addDays(date: string, days: number): string {
  const d = toUtc(date);
  d.setUTCDate(d.getUTCDate() + days);
  return fromUtc(d);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / 86_400_000);
}

/** The Friday that starts the OTT week (Friday to Thursday) containing `date`. */
export function ottWeekStart(date: string): string {
  const dow = toUtc(date).getUTCDay(); // 0 Sun … 5 Fri
  return addDays(date, -((dow - 5 + 7) % 7));
}

export function isFriday(date: string): boolean {
  return isDate(date) && toUtc(date).getUTCDay() === 5;
}

/** Songs and chart weeks start on a Monday (PRD 9.9 editions.period_start). */
export function songsWeekStart(date: string): string {
  const dow = toUtc(date).getUTCDay(); // 0 Sun … 1 Mon
  return addDays(date, -((dow - 1 + 7) % 7));
}

export function isMonday(date: string): boolean {
  return isDate(date) && toUtc(date).getUTCDay() === 1;
}

const dayMonth = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });
const dayMonthYear = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
const weekday = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
const monthYear = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long", year: "numeric" });

/** "2 – 8 Jan 2027" for the week starting on `friday`. */
export function weekLabel(friday: string): string {
  const end = addDays(friday, 6);
  return `${dayMonth.format(toUtc(friday)).replace(" Sept", " Sep")} – ${dayMonthYear.format(toUtc(end)).replace(" Sept", " Sep")}`;
}

const longDM = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long" });
const longDMY = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });

/**
 * "1 to 7 January 2027", "26 December 2026 to 1 January 2027": the public
 * site's wording for a week (public prd 9.10). Keep in step with the site's
 * lib/site/week.ts weekRangeText().
 */
export function weekRangeText(friday: string): string {
  const end = addDays(friday, 6);
  const sameMonth = friday.slice(0, 7) === end.slice(0, 7);
  const sameYear = friday.slice(0, 4) === end.slice(0, 4);
  const first = sameMonth ? String(toUtc(friday).getUTCDate()) : sameYear ? longDM.format(toUtc(friday)) : longDMY.format(toUtc(friday));
  return `${first} to ${longDMY.format(toUtc(end))}`;
}

export function dayLabel(date: string): string {
  return weekday.format(toUtc(date)).replace(" Sept", " Sep");
}

export function shortDate(date: string | null | undefined): string {
  return date ? dayMonthYear.format(toUtc(date)).replace(" Sept", " Sep") : "—";
}

/** "2027-01" → first and last day of that month. */
export function monthRange(month: string): { start: string; end: string } | null {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null;
  const start = `${month}-01`;
  const d = toUtc(start);
  d.setUTCMonth(d.getUTCMonth() + 1);
  d.setUTCDate(0);
  return { start, end: fromUtc(d) };
}

export function monthLabel(month: string): string {
  return monthYear.format(toUtc(`${month}-01`));
}

export function shiftMonth(month: string, by: number): string {
  const d = toUtc(`${month}-01`);
  d.setUTCMonth(d.getUTCMonth() + by);
  return fromUtc(d).slice(0, 7);
}

/** Public paths (keep in step with lib/site/paths.ts on the public site and public.edition_path()). */
export const sitePaths = {
  tracker: (slug: string) => `/box-office/${slug}`,
  roundup: (slug: string) => `/reviews/${slug}`,
  ottWeek: (friday: string) => `/ott/week/${friday}`,
  songsWeek: (monday: string) => `/songs/week/${monday}`,
  releasesMonth: (month: string) => `/releases/${monthLabel(month).toLowerCase().replace(" ", "-")}`,
};

/** Day number of a box office date: release day is 1, the day before (paid previews) is 0. */
export function dayNumber(releaseDate: string | null, date: string): number | null {
  if (!releaseDate || !isDate(releaseDate) || !isDate(date)) return null;
  const n = daysBetween(releaseDate, date) + 1;
  return n >= 0 ? n : null;
}

/** "Paste rows" headers (PRD 8.8, 8.9, 8.10). */
export const BO_HEADER = ["date", "region", "metric", "language_version", "amount", "unit", "kind", "is_cumulative", "source_url", "source_publisher"] as const;
export const REVIEW_HEADER = ["outlet", "critic_name", "url", "published_on", "rating_value", "rating_scale", "sentiment", "verdict_line"] as const;
export const OTT_HEADER = ["movie_slug", "platform_slug", "release_date", "release_type", "languages", "confirmed", "source_url", "source_publisher"] as const;

// ---------------------------------------------------------------------------
// Reviews (PRD 8.9)
// ---------------------------------------------------------------------------

export function wordCount(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

/** Longest run of words two texts share (case and punctuation ignored). */
export function sharedRun(a: string, b: string): number {
  const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
  const x = words(a);
  const y = words(b);
  let best = 0;
  const prev = new Array(y.length + 1).fill(0);
  for (let i = 1; i <= x.length; i++) {
    let diag = 0;
    for (let j = 1; j <= y.length; j++) {
      const keep = prev[j];
      prev[j] = x[i - 1] === y[j - 1] ? diag + 1 : 0;
      if (prev[j] > best) best = prev[j];
      diag = keep;
    }
  }
  return best;
}

/** Score out of 10 for display (list average only). */
export function scoreOutOf10(value: number | null, scale: number | null): number | null {
  if (value === null || !scale) return null;
  return (Number(value) / scale) * 10;
}
