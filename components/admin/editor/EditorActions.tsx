"use client";

import { StatusBanner } from "@/components/admin/StatusBanner";
import type { FormState } from "@/lib/form";
import { ActionBar, IntentButton } from "./EditorBits";

/**
 * Common action bar (PRD 8): Save draft · Preview · Mark ready for review ·
 * Schedule · Publish (or Update / Unpublish when live) · Archive. Same order
 * on every editor; buttons that don't apply to the current status are hidden.
 */
export function EditorActions({
  status,
  isNew,
  pending,
  canReady = false,
  canSchedule = false,
  note,
}: {
  status: string;
  isNew: boolean;
  pending: boolean;
  canReady?: boolean;
  canSchedule?: boolean;
  note?: React.ReactNode;
}) {
  if (isNew) {
    return (
      <ActionBar note={note ?? "Preview and Publish appear after the first save."}>
        <IntentButton intent="save" pending={pending} variant="primary" testId="save-draft">
          Save draft
        </IntentButton>
      </ActionBar>
    );
  }
  const live = status === "published";
  const scheduled = status === "scheduled";
  return (
    <ActionBar note={note}>
      {!live && (
        <IntentButton intent="save" pending={pending} testId="save-draft">
          Save draft
        </IntentButton>
      )}
      {!live && (
        <IntentButton intent="preview" pending={pending} testId="preview">
          Preview
        </IntentButton>
      )}
      {canReady && status === "draft" && (
        <IntentButton intent="ready" pending={pending} testId="mark-ready">
          Mark ready for review
        </IntentButton>
      )}
      {canSchedule && !live && (
        <IntentButton intent="check_schedule" pending={pending} testId="schedule">
          Schedule
        </IntentButton>
      )}
      {live ? (
        <IntentButton intent="check_update" pending={pending} variant="primary" testId="update">
          Update
        </IntentButton>
      ) : (
        <IntentButton intent="check_publish" pending={pending} variant="primary" testId="publish">
          Publish
        </IntentButton>
      )}
      {(live || scheduled) && (
        <IntentButton intent="unpublish" pending={pending} testId="unpublish">
          Unpublish
        </IntentButton>
      )}
      {status !== "archived" && (
        <IntentButton intent="archive" pending={pending} variant="ghost" testId="archive" className="text-destructive hover:text-destructive">
          Archive
        </IntentButton>
      )}
    </ActionBar>
  );
}

/** Result banner for editors, with the private preview link when there is one. */
export function EditorBanner({ state, labels }: { state: FormState; labels: (name: string) => string | undefined }) {
  if (state.status === "idle") return null;
  return (
    <div className="space-y-2">
      <StatusBanner state={state} labels={labels} />
      {state.previewUrl && state.status === "success" && (
        <p className="text-sm break-all">
          <a href={state.previewUrl} target="_blank" rel="noopener noreferrer" data-testid="preview-url" className="font-medium underline underline-offset-4">
            {state.previewUrl}
          </a>
        </p>
      )}
    </div>
  );
}
