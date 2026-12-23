import { requireAdminPage, requireStaff } from "@/lib/auth";

/**
 * Checks the session, then renders its children. Use inside <Suspense> so the
 * page's static frame can render first (Next 16 instant navigations).
 */
export async function StaffGate({ admin = false, children }: { admin?: boolean; children: React.ReactNode }) {
  if (admin) await requireAdminPage();
  else await requireStaff();
  return <>{children}</>;
}
