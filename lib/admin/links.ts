import { isHttpsUrl } from "@/lib/sources";

// Official links (PRD 8.5 section 7, 8.6): fixed keys, https only.
export const OFFICIAL_LINKS = {
  website: { label: "Official website", hosts: null },
  instagram: { label: "Instagram", hosts: ["instagram.com"] },
  x: { label: "X (Twitter)", hosts: ["x.com", "twitter.com"] },
  youtube: { label: "YouTube channel", hosts: ["youtube.com"] },
} as const;

export type OfficialLinkKey = keyof typeof OFFICIAL_LINKS;

export function linkFieldName(key: OfficialLinkKey) {
  return `official_links.${key}`;
}

/** Reads official_links.* fields. Errors are keyed by field name. */
export function readOfficialLinks(formData: FormData, keys: readonly OfficialLinkKey[]) {
  const links: Record<string, string> = {};
  const errors: Record<string, string> = {};
  for (const key of keys) {
    const name = linkFieldName(key);
    const value = String(formData.get(name) ?? "").trim();
    if (!value) continue;
    if (!isHttpsUrl(value) || value.length > 500) {
      errors[name] = "Enter a full https:// address, or leave it empty";
      continue;
    }
    const hosts = OFFICIAL_LINKS[key].hosts;
    if (hosts) {
      const host = new URL(value).hostname.toLowerCase().replace(/^(www|m)\./, "");
      if (!hosts.some((h) => host === h)) {
        errors[name] = `Use a ${hosts[0]} address`;
        continue;
      }
    }
    links[key] = value;
  }
  return { links, errors };
}

export function linkValues(json: unknown, keys: readonly OfficialLinkKey[]): Record<string, string> {
  const obj = json && typeof json === "object" ? (json as Record<string, unknown>) : {};
  return Object.fromEntries(keys.map((k) => [k, typeof obj[k] === "string" ? (obj[k] as string) : ""]));
}

export function linkLabels(keys: readonly OfficialLinkKey[]): Record<string, string> {
  return Object.fromEntries(keys.map((k) => [linkFieldName(k), OFFICIAL_LINKS[k].label]));
}

export const PERSON_LINKS = ["instagram", "x", "website"] as const satisfies readonly OfficialLinkKey[];
export const MOVIE_LINKS = ["website", "instagram", "x", "youtube"] as const satisfies readonly OfficialLinkKey[];
