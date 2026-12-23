import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { NoticeBanner } from "@/components/admin/StatusBanner";

export const metadata: Metadata = { title: "Dashboard" };

// Phase 0: placeholder. The widgets in PRD 8.1 arrive with the content they
// summarise (Phase 1: ready for review, scheduled, published today, ...).
export default async function DashboardPage({ searchParams }: PageProps<"/admin">) {
  const [staff, params] = await Promise.all([requireStaff(), searchParams]);

  return (
    <div className="max-w-3xl space-y-6">
      {params.password_saved && <NoticeBanner tone="success">Your password is saved.</NoticeBanner>}
      <div>
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="mt-1 text-sm text-zinc-600">Signed in as {staff.displayName} ({staff.role}).</p>
      </div>
      <section className="rounded-lg border border-zinc-200 bg-white p-5">
        <h2 className="text-lg font-medium">What needs doing today</h2>
        <p className="mt-2 text-sm text-zinc-700">
          The dashboard widgets (ready for review, scheduled, published today, box office to update and more) arrive in
          Phase 1, together with posts, movies, people, sources and media.
        </p>
      </section>
      {staff.role === "admin" && (
        <section className="rounded-lg border border-zinc-200 bg-white p-5">
          <h2 className="text-lg font-medium">Available now</h2>
          <ul className="mt-2 list-disc pl-5 text-sm">
            <li>
              <Link href="/admin/settings/users" className="underline">
                Users
              </Link>
              : invite editors, change roles, deactivate accounts.
            </li>
          </ul>
        </section>
      )}
    </div>
  );
}
