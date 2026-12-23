import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/admin/AuthShell";
import { NoticeBanner } from "@/components/admin/StatusBanner";
import { safeAdminPath } from "@/lib/auth";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };

const NOTICES: Record<string, { tone: "success" | "error" | "info"; text: string }> = {
  inactive: { tone: "error", text: "Your account is not active. Ask an admin to check your account." },
  link: { tone: "error", text: "That link is invalid or has expired. Ask for a new one." },
};

export default function LoginPage({ searchParams }: PageProps<"/admin/login">) {
  return (
    <AuthShell title="Sign in">
      <Suspense fallback={null}>
        <LoginContent searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function LoginContent({ searchParams }: { searchParams: PageProps<"/admin/login">["searchParams"] }) {
  const params = await searchParams;
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const notice = NOTICES[first(params.error) ?? ""];

  return (
    <>
      {notice && <NoticeBanner tone={notice.tone}>{notice.text}</NoticeBanner>}
      {first(params.signed_out) && <NoticeBanner tone="success">You have signed out.</NoticeBanner>}
      {first(params.reset) && <NoticeBanner tone="success">Password saved. Sign in with your new password.</NoticeBanner>}
      <LoginForm next={safeAdminPath(first(params.next))} />
    </>
  );
}
