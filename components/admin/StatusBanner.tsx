import Link from "next/link";
import { CircleAlert, CircleCheck, Info } from "lucide-react";
import type { FormState } from "@/lib/form";

const TONES = {
  success: { cls: "border-success/30 bg-success-soft text-success", Icon: CircleCheck },
  error: { cls: "border-destructive/30 bg-destructive-soft text-destructive", Icon: CircleAlert },
  info: { cls: "border-border bg-muted text-foreground", Icon: Info },
} as const;

function Banner({
  tone,
  children,
}: {
  tone: keyof typeof TONES;
  children: React.ReactNode;
}) {
  const { cls, Icon } = TONES[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`flex gap-2.5 rounded-lg border px-3.5 py-3 text-sm ${cls}`}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/**
 * Persistent inline banner (PRD rule A9): role="status" for success,
 * role="alert" for errors. Errors list each field by its visible label.
 */
export function StatusBanner({
  state,
  labels = {},
}: {
  state: FormState;
  /** Visible label per field name, or a function for row fields like sources[0].url. */
  labels?: Record<string, string> | ((name: string) => string | undefined);
}) {
  if (state.status === "idle") return null;
  const labelFor = (name: string) => (typeof labels === "function" ? labels(name) : labels[name]) ?? name;

  const link = state.link && (
    <Link href={state.link.href} className="ml-1 font-medium underline underline-offset-4">
      {state.link.label}
    </Link>
  );

  if (state.status === "success") {
    return (
      <Banner tone="success">
        {state.message ?? "Saved."}
        {link}
      </Banner>
    );
  }

  const fieldErrors = Object.entries(state.fieldErrors ?? {});
  return (
    <Banner tone="error">
      <p className="font-medium">
        {state.message ?? "Please fix the errors below."}
        {link}
      </p>
      {fieldErrors.length > 0 && (
        <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
          {fieldErrors.map(([name, error]) => (
            <li key={name}>
              {labelFor(name)}: {error}
            </li>
          ))}
        </ul>
      )}
    </Banner>
  );
}

/** Banner for messages that come from the URL (e.g. ?error=inactive). */
export function NoticeBanner({ tone, children }: { tone: "success" | "error" | "info"; children: React.ReactNode }) {
  return <Banner tone={tone}>{children}</Banner>;
}
