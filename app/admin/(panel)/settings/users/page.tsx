import type { Metadata } from "next";
import { requireAdminPage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { NoticeBanner } from "@/components/admin/StatusBanner";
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
  dateStyle: "medium",
  timeStyle: "short",
  hourCycle: "h23",
});

function formatIst(value: string | null) {
  return value ? `${ist.format(new Date(value))} IST` : "Never";
}

// PRD 8.21 Users: list with name, email, role, active, last sign-in;
// Invite user; Change role; Deactivate / Reactivate.
export default async function UsersPage() {
  const me = await requireAdminPage();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_list_users");
  const users = (data ?? []) as UserRow[];

  return (
    <div className="max-w-5xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Users</h1>
        <p className="mt-1 text-sm text-zinc-600">
          Public sign-up is off. Invite people here; they choose a password from the email link.
        </p>
      </div>

      <section className="rounded-lg border border-zinc-200 bg-white p-5">
        <h2 className="mb-4 text-lg font-medium">Invite user</h2>
        <InviteUserForm />
      </section>

      <section>
        <h2 className="mb-3 text-lg font-medium">All users</h2>
        {error && <NoticeBanner tone="error">Couldn&apos;t load users. Reload the page.</NoticeBanner>}
        <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-xs uppercase text-zinc-600">
              <tr>
                <th scope="col" className="px-4 py-2">Name</th>
                <th scope="col" className="px-4 py-2">Email</th>
                <th scope="col" className="px-4 py-2">Role</th>
                <th scope="col" className="px-4 py-2">Active</th>
                <th scope="col" className="px-4 py-2">Last sign-in</th>
                <th scope="col" className="px-4 py-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {users.map((u) => (
                <tr key={u.id} className="align-top">
                  <td className="px-4 py-3 font-medium">
                    {u.display_name}
                    {u.id === me.id && <span className="ml-1 text-xs text-zinc-500">(you)</span>}
                  </td>
                  <td className="px-4 py-3">{u.email}</td>
                  <td className="px-4 py-3 capitalize">{u.role}</td>
                  <td className="px-4 py-3">{u.is_active ? "Yes" : "No"}</td>
                  <td className="px-4 py-3">
                    {u.last_sign_in_at ? formatIst(u.last_sign_in_at) : u.invited_at ? "Invited, not signed in yet" : "Never"}
                  </td>
                  <td className="px-4 py-3">
                    <UserRowActions userId={u.id} displayName={u.display_name} role={u.role} isActive={u.is_active} isSelf={u.id === me.id} />
                  </td>
                </tr>
              ))}
              {users.length === 0 && !error && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-zinc-500">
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
