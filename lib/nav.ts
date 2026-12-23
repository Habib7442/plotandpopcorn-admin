import {
  ArrowRightLeft,
  CalendarDays,
  Clapperboard,
  FilePen,
  FileText,
  History,
  House,
  Image,
  KeyRound,
  LayoutDashboard,
  Link2,
  MonitorPlay,
  Music,
  Settings,
  Sparkles,
  Star,
  Tags,
  TrendingUp,
  Tv,
  UserCog,
  Users,
  type LucideIcon,
} from "lucide-react";

// Sidebar in the fixed order of PRD section 7. `phase` says when a screen is
// built; screens with phase > 0 render a "Coming in Phase N" page until then.

/** Screens up to this phase are built; later ones show a "P2"… badge. */
export const BUILT_PHASE = 1;

export type NavItem = {
  label: string;
  href: string;
  phase: number;
  icon: LucideIcon;
  adminOnly?: boolean;
};

export type NavGroup = {
  label: string | null;
  adminOnly?: boolean;
  items: NavItem[];
};

export const NAV: NavGroup[] = [
  { label: null, items: [{ label: "Dashboard", href: "/admin", phase: 0, icon: LayoutDashboard }] },
  {
    label: "Content",
    items: [
      { label: "Posts", href: "/admin/posts", phase: 1, icon: FileText },
      { label: "Movies & series", href: "/admin/movies", phase: 1, icon: Clapperboard },
      { label: "People", href: "/admin/people", phase: 1, icon: Users },
    ],
  },
  {
    label: "Release coverage",
    items: [
      { label: "Box office", href: "/admin/box-office", phase: 2, icon: TrendingUp },
      { label: "Reviews roundups", href: "/admin/reviews", phase: 2, icon: Star },
      { label: "OTT releases", href: "/admin/ott", phase: 2, icon: Tv },
      { label: "Release calendar", href: "/admin/releases", phase: 2, icon: CalendarDays },
    ],
  },
  {
    label: "Discovery",
    items: [
      { label: "Mood picks", href: "/admin/moods", phase: 3, icon: Sparkles },
      { label: "Songs & charts", href: "/admin/songs", phase: 3, icon: Music },
      { label: "Homepage", href: "/admin/homepage", phase: 3, icon: House },
    ],
  },
  {
    label: "Library",
    items: [
      { label: "Sources", href: "/admin/sources", phase: 1, icon: Link2 },
      { label: "Media", href: "/admin/media", phase: 1, icon: Image },
    ],
  },
  {
    label: "Trust",
    items: [
      { label: "Corrections", href: "/admin/corrections", phase: 3, icon: FilePen },
      { label: "Redirects", href: "/admin/redirects", phase: 1, icon: ArrowRightLeft },
      { label: "Audit log", href: "/admin/audit", phase: 1, icon: History },
    ],
  },
  {
    label: "Settings",
    adminOnly: true,
    items: [
      { label: "Site settings", href: "/admin/settings", phase: 1, icon: Settings, adminOnly: true },
      { label: "Categories", href: "/admin/settings/categories", phase: 1, icon: Tags, adminOnly: true },
      { label: "Platforms", href: "/admin/settings/platforms", phase: 1, icon: MonitorPlay, adminOnly: true },
      { label: "Users", href: "/admin/settings/users", phase: 0, icon: UserCog, adminOnly: true },
      { label: "API keys (optional)", href: "/admin/settings/api-keys", phase: 4, icon: KeyRound, adminOnly: true },
    ],
  },
];

/** Pages that exist but are not in the sidebar. */
const EXTRA: NavItem[] = [{ label: "Search", href: "/admin/search", phase: 1, icon: LayoutDashboard }];

export function findNavItem(path: string): NavItem | undefined {
  for (const group of NAV) {
    for (const item of group.items) if (item.href === path) return item;
  }
  return EXTRA.find((item) => item.href === path);
}
