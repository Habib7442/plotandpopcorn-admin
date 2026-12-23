"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV } from "@/lib/nav";

export function SidebarNav({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();

  const isCurrent = (href: string) =>
    href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`);

  // Settings' own page (/admin/settings) should not stay highlighted on its sub-pages.
  const current = (href: string) =>
    href === "/admin/settings" ? pathname === href : isCurrent(href);

  return (
    <nav aria-label="Admin sections" className="space-y-5">
      {NAV.filter((g) => isAdmin || !g.adminOnly).map((group) => (
        <div key={group.label ?? "main"}>
          {group.label && (
            <h2 className="mb-1 px-3 text-xs font-semibold uppercase tracking-wide text-zinc-500">
              {group.label}
              {group.adminOnly && <span className="normal-case"> (admin only)</span>}
            </h2>
          )}
          <ul className="space-y-0.5">
            {group.items
              .filter((item) => isAdmin || !item.adminOnly)
              .map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={current(item.href) ? "page" : undefined}
                    className="flex items-center justify-between rounded-md px-3 py-1.5 text-sm text-zinc-700 hover:bg-zinc-200 aria-[current=page]:bg-zinc-900 aria-[current=page]:text-white"
                  >
                    <span>{item.label}</span>
                    {item.phase > 0 && <span className="text-[10px] uppercase opacity-60">Phase {item.phase}</span>}
                  </Link>
                </li>
              ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
