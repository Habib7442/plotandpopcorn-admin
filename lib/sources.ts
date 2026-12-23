import { z } from "zod";

// PRD 4.2 / 8.15: one shared library; fan pages and "sources say" have no type.
export const SOURCE_TYPES = [
  { value: "official", label: "Official (makers, stars, platform, channel)" },
  { value: "independent_tracker", label: "Independent tracker" },
  { value: "news_outlet", label: "News outlet" },
  { value: "platform_announcement", label: "Platform announcement" },
  { value: "chart", label: "Chart" },
  { value: "other_reputable", label: "Other reputable" },
] as const;

export type SourceType = (typeof SOURCE_TYPES)[number]["value"];
export const SOURCE_TYPE_VALUES = SOURCE_TYPES.map((t) => t.value) as [SourceType, ...SourceType[]];

export function sourceTypeLabel(value: string): string {
  return SOURCE_TYPES.find((t) => t.value === value)?.label.replace(/ \(.*\)$/, "") ?? value;
}

/**
 * Normalises a source URL so the unique index deduplicates it (PRD 9.5):
 * https only, lower-case host, no utm_* parameters, no #fragment.
 * Returns null when the URL is not a valid https URL.
 */
export function normalizeSourceUrl(input: string): string | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !url.hostname.includes(".")) return null;
  url.hostname = url.hostname.toLowerCase();
  url.hash = "";
  // Always re-serialise the query the same way, whether or not anything was
  // removed, so equivalent URLs normalise to the same string.
  const params = new URLSearchParams(url.search);
  for (const key of [...new Set(params.keys())]) {
    if (key.toLowerCase().startsWith("utm_")) params.delete(key);
  }
  const query = params.toString();
  url.search = query ? `?${query}` : "";
  if (url.port === "443") url.port = "";
  return url.toString();
}

/** True for a parseable https:// URL with a dotted host (so out-of-range ports etc. fail). */
export function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.includes(".") && !/\s/.test(value);
  } catch {
    return false;
  }
}

export const httpsUrl = z
  .string()
  .trim()
  .max(2000, "Use at most 2,000 characters")
  .refine(isHttpsUrl, "Enter a full https:// address");

export const optionalHttpsUrl = z
  .string()
  .trim()
  .max(2000, "Use at most 2,000 characters")
  .refine((v) => v === "" || isHttpsUrl(v), "Enter a full https:// address, or leave it empty")
  .transform((v) => (v === "" ? null : v));
