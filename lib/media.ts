// Media rules (PRD 8.17, 11).

export const MEDIA_ORIGINS = [
  { value: "own_made", label: "Made by PlotandPopcorn" },
  { value: "licensed", label: "Licensed" },
  { value: "press_kit", label: "Studio press kit" },
  { value: "official_social", label: "Official social post" },
] as const;

export type MediaOrigin = (typeof MEDIA_ORIGINS)[number]["value"];
export const MEDIA_ORIGIN_VALUES = MEDIA_ORIGINS.map((o) => o.value) as [MediaOrigin, ...MediaOrigin[]];

export function originLabel(value: string): string {
  return MEDIA_ORIGINS.find((o) => o.value === value)?.label ?? value;
}

/** What the image is for; sets the minimum width (PRD 8.17, 11.5). */
export const MEDIA_USES = [
  { value: "cover", label: "Post cover or backdrop (min 1200 px wide)", minWidth: 1200 },
  { value: "poster", label: "Movie poster (min 600 px wide)", minWidth: 600 },
  { value: "person", label: "Person photo (min 600 px wide)", minWidth: 600 },
  { value: "other", label: "Other, such as a platform logo (min 200 px wide)", minWidth: 200 },
] as const;

export type MediaUse = (typeof MEDIA_USES)[number]["value"];
export const MEDIA_USE_VALUES = MEDIA_USES.map((u) => u.value) as [MediaUse, ...MediaUse[]];

export function minWidthFor(use: MediaUse): number {
  return MEDIA_USES.find((u) => u.value === use)?.minWidth ?? 600;
}

export const MAX_BYTES = 5 * 1024 * 1024;
export const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
