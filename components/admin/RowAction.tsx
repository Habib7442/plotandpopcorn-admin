"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/admin/SubmitButton";
import { idle, type FormState } from "@/lib/form";

/** A one-button form for a table row (Publish / Unpublish). Errors show under the button. */
export function RowAction({
  action,
  hidden,
  label,
  srLabel,
  pendingText = "Saving…",
  variant = "secondary",
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  hidden: Record<string, string>;
  label: string;
  /** Extra words for screen readers, so each row's button has a unique name (rule A13). */
  srLabel?: string;
  pendingText?: string;
  variant?: "primary" | "secondary" | "danger";
}) {
  const [state, formAction] = useActionState(action, idle);
  return (
    <form action={formAction} className="inline-block">
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <SubmitButton size="sm" variant={variant} pendingText={pendingText}>
        {label}
        {srLabel && <span className="sr-only"> {srLabel}</span>}
      </SubmitButton>
      {state.status === "error" && (
        <p role="alert" className="mt-1 max-w-56 text-xs text-destructive">
          {state.message}
        </p>
      )}
    </form>
  );
}
