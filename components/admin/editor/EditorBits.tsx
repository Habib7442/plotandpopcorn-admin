"use client";

import { Button } from "@/components/ui/button";
import { TextField } from "@/components/admin/Field";

/** One editor section with an <h2> (rule A8). */
export function Section({ id, title, description, children }: { id: string; title: string; description?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-labelledby={`${id}-heading`} className="space-y-5 rounded-xl border bg-card p-4 sm:p-6">
      <div>
        <h2 id={`${id}-heading`} className="text-base font-semibold">
          {title}
        </h2>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}

/** A submit button that sends `intent` (rules A2, A3: fixed wording). */
export function IntentButton({
  intent,
  children,
  pending,
  testId,
  variant = "secondary",
  className,
}: {
  intent: string;
  children: React.ReactNode;
  pending: boolean;
  testId?: string;
  variant?: "primary" | "secondary" | "danger" | "ghost";
  className?: string;
}) {
  const v = { primary: "default", secondary: "outline", danger: "destructive", ghost: "ghost" } as const;
  return (
    <Button
      type="submit"
      name="intent"
      value={intent}
      variant={v[variant]}
      disabled={pending}
      aria-disabled={pending}
      data-testid={testId}
      className={`h-9 px-4 ${className ?? ""}`}
    >
      {children}
    </Button>
  );
}

/** Sticky action bar at the bottom of every editor (rule A8). */
export function ActionBar({ children, note }: { children: React.ReactNode; note?: React.ReactNode }) {
  return (
    <div className="sticky bottom-0 z-20 -mx-4 border-t bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:-mx-6 sm:px-6">
      <div className="flex flex-wrap items-center gap-2">
        {children}
        {note && <span className="ml-auto text-xs text-muted-foreground" aria-live="polite">{note}</span>}
      </div>
    </div>
  );
}

/** Text date input, YYYY-MM-DD (rule A5). */
export function DateField(props: { label: string; name: string; defaultValue?: string; error?: string; hint?: string; required?: boolean }) {
  return <TextField {...props} placeholder="YYYY-MM-DD" inputMode="numeric" hint={props.hint ?? "Format YYYY-MM-DD"} />;
}

/** Native checkboxes for multi-value fields like genres[] (rule A4: native controls). */
export function CheckboxGroup({
  legend,
  name,
  options,
  defaultValues,
  error,
}: {
  legend: string;
  name: string;
  options: { value: string; label: string }[];
  defaultValues: string[];
  error?: string;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
        {options.map((o) => {
          const id = `${name}-${o.value}`;
          return (
            <label key={o.value} htmlFor={id} className="flex items-center gap-2 text-sm">
              <input
                id={id}
                type="checkbox"
                name={name}
                value={o.value}
                defaultChecked={defaultValues.includes(o.value)}
                className="size-4 rounded border-input accent-primary"
              />
              {o.label}
            </label>
          );
        })}
      </div>
      {error && <p className="mt-1.5 text-sm text-destructive">{error}</p>}
    </fieldset>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const tone: Record<string, string> = {
    draft: "bg-muted text-foreground",
    scheduled: "bg-warning-soft text-warning",
    published: "bg-success-soft text-success",
    archived: "bg-destructive-soft text-destructive",
  };
  const label = status.charAt(0).toUpperCase() + status.slice(1);
  return (
    <span data-testid="status" className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${tone[status] ?? tone.draft}`}>
      {label}
    </span>
  );
}
