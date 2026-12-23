"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { NoticeBanner } from "@/components/admin/StatusBanner";
import { completeEmailLink } from "./actions";

type Status = "working" | "invalid" | "error";

export function EmailLinkSession() {
  const [status, setStatus] = useState<Status>("working");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const next = new URLSearchParams(window.location.search).get("next") ?? "/admin/set-password";
    const accessToken = fragment.get("access_token");
    const refreshToken = fragment.get("refresh_token");

    // Take the tokens out of the address bar and history straight away.
    window.history.replaceState(null, "", window.location.pathname);

    if (!accessToken || !refreshToken || fragment.has("error")) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the URL fragment
      setStatus("invalid");
      return;
    }

    completeEmailLink(accessToken, refreshToken, next)
      .then((result) => {
        if (result.ok) window.location.replace(result.next);
        else setStatus(result.reason);
      })
      // The request itself failed (network, server error): not the link's fault.
      .catch(() => setStatus("error"));
  }, []);

  if (status === "working") {
    return <NoticeBanner tone="info">Signing you in…</NoticeBanner>;
  }

  return (
    <div className="space-y-4">
      <NoticeBanner tone="error">
        {status === "invalid"
          ? "This link has expired or was already used. Ask an admin to send a new invite, or reset your password."
          : "We couldn't sign you in. Check your connection and open the link from your email again. If it keeps failing, reset your password."}
      </NoticeBanner>
      <p className="text-sm">
        <Link href="/admin/forgot-password" className="font-medium underline underline-offset-4">
          Reset password
        </Link>
        <span className="text-muted-foreground"> · </span>
        <Link href="/admin/login" className="font-medium underline underline-offset-4">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}
