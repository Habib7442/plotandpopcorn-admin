// Sidebar in the fixed order of PRD section 7. `phase` says when a screen is
// built; screens with phase > 0 render a "Coming in Phase N" page until then.

export type NavItem = {
  label: string;
  href: string;
  phase: number;
  adminOnly?: boolean;
};

export type NavGroup = {
  label: string | null;
  adminOnly?: boolean;
  items: NavItem[];
};

export const NAV: NavGroup[] = [
  { label: null, items: [{ label: "Dashboard", href: "/admin", phase: 0 }] },
  {
    label: "Content",
    items: [
      { label: "Posts", href: "/admin/posts", phase: 1 },
      { label: "Movies & series", href: "/admin/movies", phase: 1 },
      { label: "People", href: "/admin/people", phase: 1 },
    ],
  },
  {
    label: "Release coverage",
    items: [
      { label: "Box office", href: "/admin/box-office", phase: 2 },
      { label: "Reviews roundups", href: "/admin/reviews", phase: 2 },
      { label: "OTT releases", href: "/admin/ott", phase: 2 },
      { label: "Release calendar", href: "/admin/releases", phase: 2 },
    ],
  },
  {
    label: "Discovery",
    items: [
      { label: "Mood picks", href: "/admin/moods", phase: 3 },
      { label: "Songs & charts", href: "/admin/songs", phase: 3 },
      { label: "Homepage", href: "/admin/homepage", phase: 3 },
    ],
  },
  {
    label: "Library",
    items: [
      { label: "Sources", href: "/admin/sources", phase: 1 },
      { label: "Media", href: "/admin/media", phase: 1 },
    ],
  },
  {
    label: "Trust",
    items: [
      { label: "Corrections", href: "/admin/corrections", phase: 3 },
      { label: "Redirects", href: "/admin/redirects", phase: 1 },
      { label: "Audit log", href: "/admin/audit", phase: 1 },
    ],
  },
  {
    label: "Settings",
    adminOnly: true,
    items: [
      { label: "Site settings", href: "/admin/settings", phase: 1, adminOnly: true },
      { label: "Categories", href: "/admin/settings/categories", phase: 1, adminOnly: true },
      { label: "Platforms", href: "/admin/settings/platforms", phase: 1, adminOnly: true },
      { label: "Users", href: "/admin/settings/users", phase: 0, adminOnly: true },
      { label: "API keys (optional)", href: "/admin/settings/api-keys", phase: 4, adminOnly: true },
    ],
  },
];

/** Pages that exist but are not in the sidebar. */
const EXTRA: NavItem[] = [{ label: "Search", href: "/admin/search", phase: 1 }];

export function findNavItem(path: string): NavItem | undefined {
  for (const group of NAV) {
    for (const item of group.items) if (item.href === path) return item;
  }
  return EXTRA.find((item) => item.href === path);
}
