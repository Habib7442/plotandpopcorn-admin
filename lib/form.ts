import type { z } from "zod";

/** Result every admin form action returns (rendered by StatusBanner + Field). */
export type FormState = {
  status: "idle" | "success" | "error";
  message?: string;
  /** keyed by input `name` */
  fieldErrors?: Record<string, string>;
  /** values to put back into the form after an error */
  values?: Record<string, string>;
  /** optional link shown in the banner, e.g. to an existing item */
  link?: { href: string; label: string };
};

export const idle: FormState = { status: "idle" };

/** Turns a failed Zod parse into field errors keyed by input name. */
export function zodFieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    if (key && !out[key]) out[key] = issue.message;
  }
  return out;
}

export function formValues(formData: FormData, keys: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of keys) {
    const value = formData.get(key);
    if (typeof value === "string") out[key] = value;
  }
  return out;
}
