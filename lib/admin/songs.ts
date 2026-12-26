// Songs and charts helpers (PRD 8.13).

export const CHARTS = [
  { value: "youtube_india", label: "YouTube Charts India", publisher: "YouTube Charts" },
  { value: "spotify_india", label: "Spotify India", publisher: "Spotify Charts" },
  { value: "billboard_india", label: "Billboard India Songs", publisher: "Billboard" },
] as const;

export type ChartName = (typeof CHARTS)[number]["value"];

export const isChart = (v: string): v is ChartName => CHARTS.some((c) => c.value === v);
export const chartLabel = (v: string) => CHARTS.find((c) => c.value === v)?.label ?? v;

export const CHART_HEADER = ["position", "song_title", "movie_slug", "previous_position", "source_url"] as const;

/**
 * Soft lyrics check (PRD 8.13): four or more consecutive short lines look like
 * pasted lyrics. Never blocks a save.
 */
export function lyricsLike(md: string | null | undefined): boolean {
  if (!md) return false;
  let run = 0;
  for (const line of md.split(/\r?\n/)) {
    const words = line.trim().split(/\s+/).filter(Boolean).length;
    if (words > 0 && words <= 8) {
      run++;
      if (run >= 4) return true;
    } else run = 0;
  }
  return false;
}
