import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Role = "admin" | "editor";

export type StaffUser = {
  id: string;
  email: string;
  displayName: string;
  role: Role;
};

/**
 * The signed-in, active staff member, or null. Cached per request so the
 * layout, header and page share one lookup.
 */
export const getStaff = cache(async (): Promise<StaffUser | null> => {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  if (!claims?.sub) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, role, is_active")
    .eq("id", claims.sub)
    .maybeSingle();

  if (!profile || !profile.is_active) return null;

  return {
    id: claims.sub,
    email: typeof claims.email === "string" ? claims.email : "",
    displayName: profile.display_name,
    role: profile.role as Role,
  };
});

/** For pages and server actions that any staff member may use. */
export async function requireStaff(): Promise<StaffUser> {
  const staff = await getStaff();
  if (!staff) redirect("/admin/login");
  return staff;
}

/** For admin-only pages: editors get a 404, as if the page did not exist. */
export async function requireAdminPage(): Promise<StaffUser> {
  const staff = await requireStaff();
  if (staff.role !== "admin") notFound();
  return staff;
}

/** For admin-only server actions: returns null instead of navigating. */
export async function getAdminForAction(): Promise<StaffUser | null> {
  const staff = await getStaff();
  return staff?.role === "admin" ? staff : null;
}

/** Only allow redirects back into the admin, never to another site. */
export function safeAdminPath(next: unknown, fallback = "/admin"): string {
  if (typeof next !== "string") return fallback;
  if (!next.startsWith("/admin") || next.startsWith("//") || next.includes("\\")) return fallback;
  if (next.startsWith("/admin/login")) return fallback;
  return next;
}
