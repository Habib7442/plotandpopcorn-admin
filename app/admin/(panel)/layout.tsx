import { Suspense } from "react";
import { LogOut } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { signOut } from "@/app/admin/login/actions";
import { AdminShell } from "@/components/admin/AdminShell";
import { SidebarNav } from "@/components/admin/SidebarNav";
import { Initials } from "@/components/admin/Initials";

// Sidebar (PRD 7) + content. Session reads sit behind <Suspense> so the
// static shell renders immediately (Cache Components).
export default function PanelLayout({ children }: LayoutProps<"/admin">) {
  return (
    <AdminShell
      nav={
        <Suspense fallback={<p className="px-3 text-sm text-sidebar-muted">Loading menu…</p>}>
          <Sidebar />
        </Suspense>
      }
      account={
        <Suspense fallback={<p className="text-sm text-sidebar-muted">Loading account…</p>}>
          <Account />
        </Suspense>
      }
    >
      {children}
    </AdminShell>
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
      <Initials name={staff.displayName} className="size-9 bg-sidebar-accent text-sidebar-accent-foreground" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-sidebar-accent-foreground">{staff.displayName}</p>
        <p className="text-xs text-sidebar-muted capitalize">{staff.role}</p>
      </div>
      <form action={signOut}>
        <button
          type="submit"
          data-testid="sign-out"
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-sidebar-foreground ring-1 ring-sidebar-border hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none"
        >
          <LogOut className="size-3.5" aria-hidden="true" />
          Sign out
        </button>
      </form>
    </div>
  );
}
