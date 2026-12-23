import type { FormState } from "@/lib/form";

/**
 * Persistent inline banner (PRD rule A9): role="status" for success,
 * role="alert" for errors. Errors list each field by its visible label.
 */
export function StatusBanner({
  state,
  labels = {},
}: {
  state: FormState;
  labels?: Record<string, string>;
}) {
  if (state.status === "idle") return null;

  if (state.status === "success") {
    return (
      <div role="status" className="rounded-md border border-green-300 bg-green-50 px-4 py-3 text-sm text-green-900">
        {state.message ?? "Saved."}
      </div>
    );
  }

  const fieldErrors = Object.entries(state.fieldErrors ?? {});
  return (
    <div role="alert" className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900">
      <p className="font-medium">{state.message ?? "Please fix the errors below."}</p>
      {fieldErrors.length > 0 && (
        <ul className="mt-2 list-disc pl-5">
          {fieldErrors.map(([name, error]) => (
            <li key={name}>
              {labels[name] ?? name}: {error}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Banner for messages that come from the URL (e.g. ?error=inactive). */
export function NoticeBanner({ tone, children }: { tone: "success" | "error" | "info"; children: React.ReactNode }) {
  const styles = {
    success: "border-green-300 bg-green-50 text-green-900",
    error: "border-red-300 bg-red-50 text-red-900",
    info: "border-sky-300 bg-sky-50 text-sky-900",
  }[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`rounded-md border px-4 py-3 text-sm ${styles}`}>
      {children}
    </div>
  );
}
