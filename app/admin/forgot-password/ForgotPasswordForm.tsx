"use client";

import { useActionState } from "react";
import { requestPasswordReset } from "./actions";
import { idle } from "@/lib/form";
import { TextField } from "@/components/admin/Field";
import { StatusBanner } from "@/components/admin/StatusBanner";
import { SubmitButton } from "@/components/admin/SubmitButton";

export function ForgotPasswordForm() {
  const [state, action] = useActionState(requestPasswordReset, idle);
  return (
    <form action={action} className="space-y-4" noValidate>
      <StatusBanner state={state} labels={{ email: "Email" }} />
      <TextField
        label="Email"
        name="email"
        type="email"
        autoComplete="username"
        required
        defaultValue={state.values?.email}
        error={state.fieldErrors?.email}
      />
      <SubmitButton testId="send-reset-link">Send reset link</SubmitButton>
    </form>
  );
}
