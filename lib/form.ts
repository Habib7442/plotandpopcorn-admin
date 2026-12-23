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
  /** Editors: publish checklist to show in the modal (PRD 12.3). */
  checks?: import("./admin/checks").Check[];
  /** Editors: which button the checklist is for ("publish", "update", "schedule"). */
  confirm?: string;
  /** Editors: public URL after publishing (rule A11), or a private preview link. */
  liveUrl?: string;
  previewUrl?: string;
  /** Quiet text for the action bar (autosave: "Saved at 14:32"). */
  note?: string;
  /** Editors: id of a new item that was saved although the save reported an error; the next save edits it. */
  savedId?: string;
  /** Changes on every result, so effects can react to a repeated result. */
  at?: number;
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
