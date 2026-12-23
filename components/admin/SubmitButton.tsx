"use client";

import { useFormStatus } from "react-dom";

/** A real <button> with fixed visible text (rules A2, A3). */
export function SubmitButton({
  children,
  testId,
  variant = "primary",
  pendingText,
  name,
  value,
}: {
  children: React.ReactNode;
  testId?: string;
  variant?: "primary" | "secondary" | "danger";
  pendingText?: string;
  name?: string;
  value?: string;
}) {
  const { pending } = useFormStatus();
  const styles = {
    primary: "bg-zinc-900 text-white hover:bg-zinc-700",
    secondary: "border border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-50",
    danger: "bg-red-700 text-white hover:bg-red-600",
  }[variant];
  return (
    <button
      type="submit"
      name={name}
      value={value}
      data-testid={testId}
      disabled={pending}
      aria-disabled={pending}
      className={`inline-flex items-center rounded-md px-4 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-zinc-900/30 disabled:opacity-60 ${styles}`}
    >
      {pending && pendingText ? pendingText : children}
    </button>
  );
}
