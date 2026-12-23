// Option lists for movies (PRD 8.5). Values match the database enums.

type Opt = { value: string; label: string };

export const KINDS: Opt[] = [
  { value: "film", label: "Film" },
  { value: "series", label: "Series" },
  { value: "documentary", label: "Documentary" },
  { value: "short", label: "Short" },
];

export const INDUSTRIES: Opt[] = [
  { value: "bollywood", label: "Bollywood (Hindi)" },
  { value: "telugu", label: "Telugu" },
  { value: "tamil", label: "Tamil" },
  { value: "malayalam", label: "Malayalam" },
  { value: "kannada", label: "Kannada" },
  { value: "bengali", label: "Bengali" },
  { value: "marathi", label: "Marathi" },
  { value: "punjabi", label: "Punjabi" },
  { value: "hollywood", label: "Hollywood" },
  { value: "other", label: "Other" },
];

export const LANGUAGES: Opt[] = [
  { value: "hi", label: "Hindi" },
  { value: "te", label: "Telugu" },
  { value: "ta", label: "Tamil" },
  { value: "ml", label: "Malayalam" },
  { value: "kn", label: "Kannada" },
  { value: "bn", label: "Bengali" },
  { value: "mr", label: "Marathi" },
  { value: "pa", label: "Punjabi" },
  { value: "en", label: "English" },
  { value: "other", label: "Other" },
];

export const GENRES: Opt[] = [
  "Action",
  "Comedy",
  "Drama",
  "Thriller",
  "Romance",
  "Horror",
  "Family",
  "Crime",
  "Sci-Fi",
  "Fantasy",
  "Animation",
  "Documentary",
  "Biopic",
  "Mystery",
  "Musical",
  "Sports",
  "War",
  "Historical",
].map((g) => ({ value: g, label: g }));

export const PRECISIONS: Opt[] = [
  { value: "day", label: "Exact day" },
  { value: "month", label: "Month" },
  { value: "quarter", label: "Quarter" },
  { value: "year", label: "Year" },
  { value: "tba", label: "To be announced" },
];

export const RELEASE_STATUSES: Opt[] = [
  { value: "announced", label: "Announced" },
  { value: "upcoming", label: "Upcoming" },
  { value: "in_theatres", label: "In theatres" },
  { value: "on_ott", label: "On OTT" },
  { value: "released", label: "Released (generic)" },
];

export const CERTIFICATES: Opt[] = [
  { value: "U", label: "U" },
  { value: "UA", label: "UA" },
  { value: "UA7", label: "UA 7+" },
  { value: "UA13", label: "UA 13+" },
  { value: "UA16", label: "UA 16+" },
  { value: "A", label: "A" },
  { value: "S", label: "S" },
  { value: "not_certified", label: "Not yet certified" },
];

export const CREDIT_ROLES: Opt[] = [
  { value: "actor", label: "Actor" },
  { value: "director", label: "Director" },
  { value: "producer", label: "Producer" },
  { value: "writer", label: "Writer" },
  { value: "music_director", label: "Music director" },
  { value: "cinematographer", label: "Cinematographer" },
  { value: "editor", label: "Editor" },
  { value: "other", label: "Other" },
];

export const AVAILABILITY_TYPES: Opt[] = [
  { value: "subscription", label: "Subscription" },
  { value: "rent", label: "Rent" },
  { value: "buy", label: "Buy" },
  { value: "free", label: "Free" },
  { value: "theatre", label: "In theatres" },
];

export const MOVIE_SOURCE_FIELDS: Opt[] = [
  { value: "release_date", label: "Release date" },
  { value: "cast", label: "Cast" },
  { value: "runtime", label: "Runtime" },
  { value: "certificate", label: "Certificate" },
  { value: "trailer", label: "Trailer" },
  { value: "other", label: "Other" },
];

export const PAGE_STATUSES: Opt[] = [
  { value: "draft", label: "Draft" },
  { value: "published", label: "Published" },
];

export const values = (opts: Opt[]) => opts.map((o) => o.value) as [string, ...string[]];
export const labelOf = (opts: Opt[], value: string | null | undefined) => opts.find((o) => o.value === value)?.label ?? value ?? "—";

/** YouTube video id from a trailer URL (PRD 8.5: YouTube only, parsed server-side). */
export function youtubeId(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, "");
  let id: string | null = null;
  if (host === "youtu.be") id = u.pathname.slice(1).split("/")[0];
  else if (host === "youtube.com" || host === "music.youtube.com") {
    if (u.pathname === "/watch") id = u.searchParams.get("v");
    else {
      const m = /^\/(?:embed|shorts|live|v)\/([^/?#]+)/.exec(u.pathname);
      id = m?.[1] ?? null;
    }
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}
