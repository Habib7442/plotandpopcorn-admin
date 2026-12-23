import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/admin/AuthShell";
import { ForgotPasswordForm } from "./ForgotPasswordForm";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell title="Forgot password">
      <p className="text-sm text-muted-foreground">Enter your email and we&apos;ll send you a link to choose a new password.</p>
      <ForgotPasswordForm />
      <Link href="/admin/login" className="inline-block text-sm font-medium underline underline-offset-4 hover:text-muted-foreground">
        Back to sign in
      </Link>
    </AuthShell>
  );
}
