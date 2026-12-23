"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Menu, Search, X } from "lucide-react";

/**
 * Dark sidebar + white content (responsive).
 * - lg and up: the sidebar is fixed on the left.
 * - below lg: the same sidebar slides in from the left when "Menu" is pressed.
 * There is only ever one sidebar in the DOM, so every label and button is
 * unique on the page (important for the browser agent, PRD section 5).
 */
export function AdminShell({
  nav,
  account,
  children,
}: {
  nav: React.ReactNode;
  account: React.ReactNode;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);

  // Close the drawer when a link inside it is followed. (Reading the URL here
  // would force this whole shell out of the static prerender.)
  const closeOnLink = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest("a[href]")) setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        menuRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="min-h-screen bg-background">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:shadow"
      >
        Skip to content
      </a>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-sidebar-border bg-sidebar px-4 text-sidebar-accent-foreground lg:hidden">
        <button
          ref={menuRef}
          type="button"
          onClick={() => setOpen(true)}
          aria-expanded={open}
          aria-controls="admin-sidebar"
          className="inline-flex items-center gap-2 rounded-md px-2 py-1.5 text-sm font-medium hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none"
        >
          <Menu className="size-5" aria-hidden="true" />
          Menu
        </button>
        <Link href="/admin" className="flex items-center gap-2 text-sm font-semibold">
          <Image src="/brand/logo-128.png" alt="" width={24} height={24} className="rounded" />
          PlotandPopcorn
        </Link>
      </header>

      {/* Backdrop (mobile only) */}
      {open && (
        <div
          aria-hidden="true"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px] lg:hidden"
        />
      )}

      <aside
        id="admin-sidebar"
        data-open={open}
        onClick={closeOnLink}
        className="fixed inset-y-0 left-0 z-50 flex w-72 -translate-x-full flex-col bg-sidebar text-sidebar-foreground transition-transform duration-200 max-lg:invisible data-[open=true]:translate-x-0 data-[open=true]:shadow-2xl max-lg:data-[open=true]:visible lg:w-64 lg:translate-x-0"
      >
        <div className="flex items-center justify-between gap-2 px-5 pt-5 pb-4">
          <Link href="/admin" className="flex items-center gap-2.5 text-[15px] font-semibold text-sidebar-accent-foreground">
            <Image src="/brand/logo-128.png" alt="" width={30} height={30} className="rounded-md" priority />
            <span className="leading-tight">
              PlotandPopcorn
              <span className="block text-xs font-normal text-sidebar-muted">Admin</span>
            </span>
          </Link>
          <button
            ref={closeRef}
            type="button"
            onClick={() => {
              setOpen(false);
              menuRef.current?.focus();
            }}
            className="rounded-md p-1.5 text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none lg:hidden"
          >
            <X className="size-5" aria-hidden="true" />
            <span className="sr-only">Close menu</span>
          </button>
        </div>

        <form action="/admin/search" method="get" role="search" className="px-4 pb-4">
          <label htmlFor="q" className="mb-1.5 block px-1 text-[11px] font-semibold tracking-[0.08em] text-sidebar-muted uppercase">
            Search admin
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-sidebar-muted" aria-hidden="true" />
            <input
              id="q"
              name="q"
              type="search"
              placeholder="Posts, movies, people"
              className="h-9 w-full rounded-full border border-sidebar-border bg-transparent pr-3 pl-9 text-sm text-sidebar-accent-foreground placeholder:text-sidebar-muted focus-visible:border-sidebar-ring focus-visible:ring-2 focus-visible:ring-sidebar-ring/40 focus-visible:outline-none"
            />
          </div>
          <button type="submit" className="sr-only focus:not-sr-only focus:mt-2 focus:text-sm">
            Search
          </button>
        </form>

        <div className="sidebar-scroll flex-1 overflow-y-auto px-2 pb-4">{nav}</div>

        <div className="border-t border-sidebar-border px-4 py-4">{account}</div>
      </aside>

      <div className="lg:pl-64">
        <main id="main" className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-10 lg:py-9">
          {children}
        </main>
      </div>
    </div>
  );
}
