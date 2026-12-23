"use client";

import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";

const VARIANT = {
  primary: "default",
  secondary: "outline",
  danger: "destructive",
} as const;

/** A real <button> with fixed visible text (rules A2, A3). */
export function SubmitButton({
  children,
  testId,
  variant = "primary",
  size = "default",
  pendingText,
  name,
  value,
  className,
}: {
  children: React.ReactNode;
  testId?: string;
  variant?: keyof typeof VARIANT;
  size?: "default" | "sm";
  pendingText?: string;
  name?: string;
  value?: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      name={name}
      value={value}
      data-testid={testId}
      disabled={pending}
      aria-disabled={pending}
      variant={VARIANT[variant]}
      className={`${size === "sm" ? "h-8 px-3" : "h-9 px-4"} ${className ?? ""}`}
    >
      {pending && pendingText ? pendingText : children}
    </Button>
  );
}
