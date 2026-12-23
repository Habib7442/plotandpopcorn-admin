// Editor buttons send an intent (PRD 8 common action bar, 12.1 status flow).

export const INTENTS = [
  "save",
  "preview",
  "ready",
  "check_publish",
  "publish",
  "check_update",
  "update",
  "check_schedule",
  "schedule",
  "unpublish",
  "archive",
  "revoke_previews",
  "autosave",
] as const;
export type Intent = (typeof INTENTS)[number];

export function readIntent(formData: FormData): Intent {
  const v = String(formData.get("intent") ?? "save");
  return (INTENTS as readonly string[]).includes(v) ? (v as Intent) : "save";
}

/** The checklist runs for these; "check_*" only shows it, the others confirm. */
export function checklistFor(intent: Intent): "publish" | "update" | "schedule" | null {
  if (intent === "check_publish" || intent === "publish") return "publish";
  if (intent === "check_update" || intent === "update") return "update";
  if (intent === "check_schedule" || intent === "schedule") return "schedule";
  return null;
}

export type Status = "draft" | "scheduled" | "published" | "archived";

/**
 * Status after an intent, or an error when the button doesn't apply.
 * (Movies and people never use "scheduled".)
 */
export function nextStatus(intent: Intent, current: Status | null): { status: Status } | { error: string } {
  const now = current ?? "draft";
  switch (intent) {
    case "save":
    case "preview":
    case "ready":
    case "autosave":
      if (now === "published") return { error: "This item is live. Use Update to change it." };
      if (now === "scheduled" && intent !== "save") return { error: "This item is scheduled. Unpublish it first to change it as a draft." };
      return { status: now === "archived" ? "draft" : now };
    case "publish":
      return { status: "published" };
    case "update":
      if (now !== "published") return { error: "Only live items can be updated. Use Publish." };
      return { status: "published" };
    case "schedule":
      return { status: "scheduled" };
    case "unpublish":
      if (now !== "published" && now !== "scheduled") return { error: "This item isn't live." };
      return { status: "draft" };
    case "archive":
      return { status: "archived" };
    default:
      return { status: now };
  }
}

export const SUCCESS_TEXT: Partial<Record<Intent, string>> = {
  save: "Draft saved.",
  autosave: "Draft saved.",
  ready: "Saved and marked ready for review.",
  publish: "Published.",
  update: "Update published.",
  schedule: "Scheduled.",
  unpublish: "Unpublished. The page is back to draft and its public URL now returns 404.",
  archive: "Archived. The public URL now returns 410 (gone).",
  preview: "Saved. Preview link created (valid for 7 days):",
};
