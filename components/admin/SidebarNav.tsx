"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BUILT_PHASE, NAV } from "@/lib/nav";

export function SidebarNav({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();

  const isCurrent = (href: string) => {
    if (href === "/admin") return pathname === "/admin";
    // Site settings' own page should not stay highlighted on its sub-pages.
    if (href === "/admin/settings") return pathname === href;
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <nav aria-label="Admin sections" className="space-y-6">
      {NAV.filter((g) => isAdmin || !g.adminOnly).map((group) => (
        <div key={group.label ?? "main"}>
          {group.label && (
            <h2 className="mb-1.5 px-3 text-[11px] font-semibold tracking-[0.08em] text-sidebar-muted uppercase">
              {group.label}
            </h2>
          )}
          <ul className="space-y-0.5">
            {group.items
              .filter((item) => isAdmin || !item.adminOnly)
              .map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={isCurrent(item.href) ? "page" : undefined}
                      className="group flex items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-foreground transition-colors hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none aria-[current=page]:bg-sidebar-accent aria-[current=page]:font-medium aria-[current=page]:text-sidebar-accent-foreground"
                    >
                      <Icon className="size-4 shrink-0 opacity-80 group-aria-[current=page]:opacity-100" aria-hidden="true" />
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.phase > BUILT_PHASE && (
                        <span className="rounded px-1.5 py-0.5 text-[10px] font-medium text-sidebar-muted ring-1 ring-sidebar-border">
                          P{item.phase}
                          <span className="sr-only"> (coming in Phase {item.phase})</span>
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
