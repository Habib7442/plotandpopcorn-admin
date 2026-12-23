import type { Metadata } from "next";
import { AuthShell } from "@/components/admin/AuthShell";
import { SetPasswordForm } from "./SetPasswordForm";

export const metadata: Metadata = { title: "Choose a password" };

// Reached from an invite or reset link (the proxy requires a signed-in, active user).
export default function SetPasswordPage() {
  return (
    <AuthShell title="Choose a password">
      <p className="text-sm text-muted-foreground">Use at least 12 characters. A short sentence works well.</p>
      <SetPasswordForm />
    </AuthShell>
  );
}
