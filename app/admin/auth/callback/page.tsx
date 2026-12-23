import type { Metadata } from "next";
import { AuthShell } from "@/components/admin/AuthShell";
import { EmailLinkSession } from "./EmailLinkSession";

export const metadata: Metadata = { title: "Signing in" };

// Supabase's default invite email signs the user in with tokens in the URL
// fragment, which only the browser can read. /admin/auth/confirm sends those
// links here.
export default function EmailLinkCallbackPage() {
  return (
    <AuthShell title="Signing in">
      <EmailLinkSession />
    </AuthShell>
  );
}
