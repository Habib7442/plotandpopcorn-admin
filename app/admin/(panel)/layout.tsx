import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { signOut } from "@/app/admin/login/actions";
import { SidebarNav } from "@/components/admin/SidebarNav";

// Sidebar + header (PRD 7). Session reads sit behind <Suspense> so the static
// shell can render immediately (Cache Components).
export default function PanelLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="flex min-h-screen bg-zinc-50 text-zinc-900">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">
        Skip to content
      </a>
      <aside className="w-60 shrink-0 border-r border-zinc-200 bg-zinc-100 px-3 py-4">
        <Link href="/admin" className="mb-5 flex items-center gap-2.5 px-3 text-base font-semibold">
          <Image src="/brand/logo-128.png" alt="" width={32} height={32} className="rounded-md" priority />
          <span>
            PlotandPopcorn
            <span className="block text-xs font-normal text-zinc-500">Admin</span>
          </span>
        </Link>
        <Suspense fallback={<p className="px-3 text-sm text-zinc-500">Loading menu…</p>}>
          <Sidebar />
        </Suspense>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-4 border-b border-zinc-200 bg-white px-6 py-3">
          <form action="/admin/search" method="get" role="search" className="flex flex-1 items-center gap-2">
            <label htmlFor="q" className="text-sm font-medium text-zinc-700">
              Search admin
            </label>
            <input
              id="q"
              name="q"
              type="search"
              className="w-full max-w-md rounded-md border border-zinc-300 px-3 py-1.5 text-sm"
            />
            <button type="submit" className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-50">
              Search
            </button>
          </form>
          <Suspense fallback={<span className="text-sm text-zinc-500">…</span>}>
            <Account />
          </Suspense>
        </header>
        <main id="main" className="flex-1 px-6 py-6">
          {children}
        </main>
      </div>
    </div>
  );
}

async function Sidebar() {
  const staff = await requireStaff();
  return <SidebarNav isAdmin={staff.role === "admin"} />;
}

async function Account() {
  const staff = await requireStaff();
  return (
    <div className="flex items-center gap-3">
      <span className="text-sm">
        <span className="font-medium">{staff.displayName}</span>{" "}
        <span className="text-zinc-500">({staff.role})</span>
      </span>
      <form action={signOut}>
        <button
          type="submit"
          data-testid="sign-out"
          className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-50"
        >
          Sign out
        </button>
      </form>
    </div>
  );
}
