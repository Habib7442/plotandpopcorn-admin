import type { PickerItem } from "@/app/admin/(panel)/pickers";
import { parseRowName } from "./rows";

type MediaRow = { id: string; alt_text: string; sanity_url: string; width: number; height: number; file_name?: string | null };

export function mediaItem(m: MediaRow | null | undefined): PickerItem | null {
  if (!m) return null;
  return {
    id: m.id,
    label: m.alt_text,
    detail: `${m.width}×${m.height}${m.file_name ? ` · ${m.file_name}` : ""}`,
    image: { src: m.sanity_url, width: m.width, height: m.height, alt: m.alt_text },
  };
}

export const MEDIA_COLUMNS = "id, alt_text, sanity_url, width, height, file_name";

const ROW_LABELS: Record<string, Record<string, string>> = {
  sources: { url: "Source URL", publisher: "Publisher", source_type: "Source type", claim: "What it supports", checked_on: "Date checked", field: "Field" },
  movie_sources: { url: "Source URL", publisher: "Publisher", source_type: "Source type", claim: "What it supports", checked_on: "Date checked", field: "Field" },
  credits: { person_id: "Person", role: "Role", character_name: "Character name", billing_order: "Billing order" },
  availability: { platform_id: "Platform", type: "Type", region: "Region", title_url: "URL to the title", verified_on: "Verified on", source_id: "Source" },
};
const ROW_TITLE: Record<string, string> = { sources: "Source", movie_sources: "Source", credits: "Credit", availability: "Where to watch" };

/** Banner labels: plain fields from `labels`, row fields as "Source 2: What it supports". */
export function labelsWithRows(labels: Record<string, string>) {
  return (name: string): string | undefined => {
    if (labels[name]) return labels[name];
    const row = parseRowName(name);
    if (!row) return undefined;
    return `${ROW_TITLE[row.prefix] ?? row.prefix} ${row.index + 1}: ${ROW_LABELS[row.prefix]?.[row.field] ?? row.field}`;
  };
}
