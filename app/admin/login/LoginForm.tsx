"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signIn } from "./actions";
import { idle } from "@/lib/form";
import { TextField } from "@/components/admin/Field";
import { StatusBanner } from "@/components/admin/StatusBanner";
import { SubmitButton } from "@/components/admin/SubmitButton";

const LABELS = { email: "Email", password: "Password" };

// PRD 6: both fields on one page, one "Sign in" button, inline errors,
// no CAPTCHA, no remember-me box, no third-party sign-in buttons.
export function LoginForm({ next }: { next: string }) {
  const [state, action] = useActionState(signIn, idle);

  return (
    <form action={action} className="space-y-4" noValidate>
      <StatusBanner state={state} labels={LABELS} />
      <input type="hidden" name="next" value={next} />
      <TextField
        label="Email"
        name="email"
        type="email"
        autoComplete="username"
        required
        defaultValue={state.values?.email}
        error={state.fieldErrors?.email}
      />
      <TextField
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
        error={state.fieldErrors?.password}
      />
      <div className="flex items-center justify-between">
        <SubmitButton testId="sign-in">Sign in</SubmitButton>
        <Link href="/admin/forgot-password" className="text-sm text-zinc-700 underline">
          Forgot password?
        </Link>
      </div>
    </form>
  );
}
