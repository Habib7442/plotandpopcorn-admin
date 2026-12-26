// Audit log helpers (PRD 8.20): where an event's item lives in the admin.

const DIRECT: Record<string, string> = {
  posts: "/admin/posts/",
  movies: "/admin/movies/",
  people: "/admin/people/",
  sources: "/admin/sources/",
  media: "/admin/media/",
  redirects: "/admin/redirects/",
  categories: "/admin/settings/categories/",
  platforms: "/admin/settings/platforms/",
  ott_releases: "/admin/ott/",
  moods: "/admin/moods/",
  songs: "/admin/songs/",
};

// Child rows link to their parent, using the parent id stored in the diff.
const PARENT: Record<string, [string, string, string?]> = {
  post_sources: ["post_id", "/admin/posts/"],
  post_movies: ["post_id", "/admin/posts/"],
  post_people: ["post_id", "/admin/posts/"],
  movie_sources: ["movie_id", "/admin/movies/"],
  movie_credits: ["movie_id", "/admin/movies/"],
  availability: ["movie_id", "/admin/movies/"],
  box_office_entries: ["movie_id", "/admin/movies/", "/box-office"],
  reviews: ["movie_id", "/admin/movies/", "/reviews"],
  mood_items: ["mood_id", "/admin/moods/"],
  post_moods: ["post_id", "/admin/posts/"],
};

export const ENTITY_LABEL: Record<string, string> = {
  posts: "Post",
  post_sources: "Post source",
  post_movies: "Post movie link",
  post_people: "Post person link",
  movies: "Movie",
  movie_sources: "Movie source",
  movie_credits: "Credit",
  availability: "Where to watch",
  people: "Person",
  sources: "Source",
  media: "Media",
  redirects: "Redirect",
  corrections: "Correction",
  categories: "Category",
  platforms: "Platform",
  site_settings: "Site settings",
  profiles: "User",
  auth: "Sign-in",
  revalidate: "Revalidation",
  box_office_entries: "Box office figure",
  reviews: "Review line",
  ott_releases: "OTT release",
  editions: "Edition",
  edition_items: "Edition pick",
  moods: "Mood",
  mood_items: "Mood pick",
  post_moods: "Post mood tag",
  songs: "Song",
  chart_entries: "Chart position",
  homepage_slots: "Homepage slot",
};

type Diff = Record<string, unknown> | null;

function fromDiff(diff: Diff, key: string): string | null {
  if (!diff) return null;
  const pick = (o: unknown) => (o && typeof o === "object" ? (o as Record<string, unknown>)[key] : undefined);
  const v = pick(diff.new) ?? pick(diff.old) ?? pick(diff[key] && (diff[key] as Record<string, unknown>).new) ?? null;
  return typeof v === "string" ? v : null;
}

export function entityHref(entityType: string, entityId: string | null, diff: Diff, action: string): string | null {
  if (action === "delete" && DIRECT[entityType]) return null;
  if (DIRECT[entityType] && entityId) return `${DIRECT[entityType]}${entityId}`;
  const parent = PARENT[entityType];
  if (parent) {
    const id = fromDiff(diff, parent[0]);
    if (id) return `${parent[1]}${id}${parent[2] ?? ""}`;
  }
  if (entityType === "site_settings") return "/admin/settings";
  if (entityType === "profiles") return "/admin/settings/users";
  return null;
}

/** Changed fields as rows of old → new (updates), or the stored values (insert/delete). */
export function diffRows(diff: Diff): { field: string; old: string; new: string }[] {
  if (!diff) return [];
  const show = (v: unknown) => (v === null || v === undefined ? "—" : typeof v === "string" ? v : JSON.stringify(v));
  const clip = (s: string) => (s.length > 400 ? `${s.slice(0, 400)}…` : s);
  if ("new" in diff && diff.new && typeof diff.new === "object" && !("old" in diff)) {
    return Object.entries(diff.new as Record<string, unknown>).map(([field, v]) => ({ field, old: "", new: clip(show(v)) }));
  }
  if ("old" in diff && diff.old && typeof diff.old === "object" && !("new" in diff)) {
    return Object.entries(diff.old as Record<string, unknown>).map(([field, v]) => ({ field, old: clip(show(v)), new: "" }));
  }
  return Object.entries(diff).map(([field, v]) => {
    const pair = (v && typeof v === "object" ? v : {}) as { old?: unknown; new?: unknown };
    return { field, old: clip(show(pair.old)), new: clip(show(pair.new)) };
  });
}
