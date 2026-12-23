"use client";

import { useActionState } from "react";
import { setPassword } from "./actions";
import { idle } from "@/lib/form";
import { TextField } from "@/components/admin/Field";
import { StatusBanner } from "@/components/admin/StatusBanner";
import { SubmitButton } from "@/components/admin/SubmitButton";

const LABELS = { password: "New password", password_confirm: "Confirm new password" };

export function SetPasswordForm() {
  const [state, action] = useActionState(setPassword, idle);
  return (
    <form action={action} className="space-y-4" noValidate>
      <StatusBanner state={state} labels={LABELS} />
      <TextField
        label="New password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        error={state.fieldErrors?.password}
      />
      <TextField
        label="Confirm new password"
        name="password_confirm"
        type="password"
        autoComplete="new-password"
        required
        error={state.fieldErrors?.password_confirm}
      />
      <SubmitButton testId="save-password">Save password</SubmitButton>
    </form>
  );
}
