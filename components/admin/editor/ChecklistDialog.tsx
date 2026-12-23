"use client";

import { useEffect, useId, useRef } from "react";
import { CircleAlert, CircleCheck, CircleX } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { FormState } from "@/lib/form";

const CONFIRM: Record<string, { label: string; title: string }> = {
  publish: { label: "Confirm publish", title: "Publish checklist" },
  update: { label: "Confirm update", title: "Update checklist" },
  schedule: { label: "Confirm schedule", title: "Schedule checklist" },
};

const ICON = {
  pass: { Icon: CircleCheck, cls: "text-success", sr: "Passed" },
  fail: { Icon: CircleX, cls: "text-destructive", sr: "Failed" },
  warn: { Icon: CircleAlert, cls: "text-warning", sr: "Warning" },
} as const;

/**
 * Publish checklist modal (PRD 12.3, rule A10). Sits inside the editor form,
 * so **Confirm publish** submits the same fields with intent=publish.
 */
export function ChecklistDialog({ state, pending }: { state: FormState; pending: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const open = Boolean(state.checks && state.confirm);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open, state.at]);

  const checks = state.checks ?? [];
  const blocked = checks.some((c) => c.level === "fail");
  const conf = CONFIRM[state.confirm ?? "publish"] ?? CONFIRM.publish;
  const hard = checks.filter((c) => /^H/.test(c.id));
  const soft = checks.filter((c) => !/^H/.test(c.id));

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-xl border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/40"
    >
      <div className="space-y-4 p-5 sm:p-6">
        <h2 id={titleId} className="text-lg font-semibold">
          {conf.title}
        </h2>
        <p role={blocked ? "alert" : "status"} className={`text-sm ${blocked ? "text-destructive" : "text-muted-foreground"}`}>
          {blocked ? "Fix the failed checks (✗) first. Close this, make the changes, then try again." : "All required checks pass. Warnings (⚠) don't block."}
        </p>
        {[
          { title: "Required", items: hard },
          { title: "Warnings", items: soft },
        ].map((group) =>
          group.items.length ? (
            <div key={group.title}>
              <h3 className="mb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{group.title}</h3>
              <ul className="space-y-1.5 text-sm" data-testid="checklist">
                {group.items.map((c, i) => {
                  const { Icon, cls, sr } = ICON[c.level];
                  return (
                    <li key={`${c.id}-${i}`} className="flex gap-2">
                      <Icon className={`mt-0.5 size-4 shrink-0 ${cls}`} aria-hidden="true" />
                      <span>
                        <span className="sr-only">{sr}: </span>
                        {c.text}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null,
        )}
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button type="button" variant="outline" className="h-9 px-4" onClick={() => ref.current?.close()}>
            Cancel
          </Button>
          <Button
            type="submit"
            name="intent"
            value={state.confirm ?? "publish"}
            disabled={blocked || pending}
            aria-disabled={blocked || pending}
            data-testid={`confirm-${state.confirm ?? "publish"}`}
            className="h-9 px-4"
          >
            {pending ? "Working…" : conf.label}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
