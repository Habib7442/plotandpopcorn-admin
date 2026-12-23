import { Suspense } from "react";
import { PageSkeleton } from "@/components/admin/PageSkeleton";
import type { Metadata } from "next";
import { Ban, Check } from "lucide-react";
import { requireAdminPage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { NoticeBanner } from "@/components/admin/StatusBanner";
import { PageHeader, SectionLabel } from "@/components/admin/PageHeader";
import { Initials } from "@/components/admin/Initials";
import { InviteUserForm, UserRowActions } from "./UserForms";

export const metadata: Metadata = { title: "Users" };

type UserRow = {
  id: string;
  email: string;
  display_name: string;
  role: "admin" | "editor";
  is_active: boolean;
  last_sign_in_at: string | null;
  invited_at: string | null;
};

const ist = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function lastSignIn(u: UserRow) {
  if (u.last_sign_in_at) return `${ist.format(new Date(u.last_sign_in_at))} IST`;
  return u.invited_at ? "Invited, not signed in yet" : "Never";
}

// Responsive table: a normal table from md up; each row becomes a stacked
// card below md, with the column name shown before each value. Same DOM at
// every size, so labels and buttons stay unique.
const th = "px-4 py-3 text-left text-xs font-medium text-muted-foreground";
const td =
  "px-4 md:py-3.5 max-md:flex max-md:items-start max-md:gap-3 max-md:py-1.5 " +
  "max-md:before:w-28 max-md:before:shrink-0 max-md:before:text-xs max-md:before:text-muted-foreground max-md:before:content-[attr(data-label)]";

// PRD 8.21 Users: list with name, email, role, active, last sign-in;
// Invite user; Change role; Deactivate / Reactivate.
async function UsersPageBody() {
  const me = await requireAdminPage();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_list_users");
  const users = (data ?? []) as UserRow[];
  const active = users.filter((u) => u.is_active).length;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Users"
        description="Public sign-up is off. Invite people here; they choose a password from the email link."
      />

      <section aria-labelledby="invite-heading" className="rounded-xl border p-5 sm:p-6">
        <div className="mb-5">
          <h2 id="invite-heading" className="text-base font-semibold">
            Invite user
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Give the agent its own <span className="font-medium text-foreground">Editor</span> account, so the audit log
            shows which changes it made.
          </p>
        </div>
        <InviteUserForm />
      </section>

      <section aria-labelledby="users-heading" className="space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <SectionLabel>
            <span id="users-heading">All users</span>
          </SectionLabel>
          <p className="text-xs text-muted-foreground">
            {active} active · {users.length} total
          </p>
        </div>
        {error && <NoticeBanner tone="error">Couldn&apos;t load users. Reload the page.</NoticeBanner>}

        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 max-md:hidden">
              <tr>
                <th scope="col" className={th}>Name</th>
                <th scope="col" className={th}>Email</th>
                <th scope="col" className={th}>Role</th>
                <th scope="col" className={th}>Status</th>
                <th scope="col" className={th}>Last sign-in</th>
                <th scope="col" className={th}>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {users.map((u) => (
                <tr key={u.id} className="align-top max-md:block max-md:py-3 md:hover:bg-muted/30">
                  <td className="px-4 md:py-3.5 max-md:block max-md:pb-2">
                    <div className="flex items-center gap-3">
                      <Initials name={u.display_name} className="size-8 bg-muted text-foreground" />
                      <span className="font-medium md:whitespace-nowrap">
                        {u.display_name}
                        {u.id === me.id && <span className="ml-1.5 text-xs font-normal text-muted-foreground">(you)</span>}
                      </span>
                    </div>
                  </td>
                  <td data-label="Email" className={`${td} max-md:break-all`}>
                    {u.email}
                  </td>
                  <td data-label="Role" className={td}>
                    <span className="inline-flex rounded-full border px-2 py-0.5 text-xs font-medium capitalize">{u.role}</span>
                  </td>
                  <td data-label="Status" className={`${td} md:whitespace-nowrap`}>
                    {u.is_active ? (
                      <span className="inline-flex items-center gap-1 text-success">
                        <Check className="size-3.5" aria-hidden="true" />
                        Active
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-muted-foreground">
                        <Ban className="size-3.5" aria-hidden="true" />
                        Deactivated
                      </span>
                    )}
                  </td>
                  <td data-label="Last sign-in" className={`${td} text-muted-foreground md:whitespace-nowrap`}>
                    {lastSignIn(u)}
                  </td>
                  <td className="px-4 md:py-3.5 max-md:block max-md:pt-3">
                    <UserRowActions
                      userId={u.id}
                      displayName={u.display_name}
                      role={u.role}
                      isActive={u.is_active}
                      isSelf={u.id === me.id}
                    />
                  </td>
                </tr>
              ))}
              {users.length === 0 && !error && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                    No users yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

// Static frame first; the session and database reads stream in inside
// <Suspense> (Next 16 instant navigations: no uncached data outside a boundary).
export default function UsersPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <UsersPageBody />
    </Suspense>
  );
}
