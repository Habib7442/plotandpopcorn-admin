"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBanner } from "@/components/admin/StatusBanner";
import { SubmitButton } from "@/components/admin/SubmitButton";
import { idle, type FormState } from "@/lib/form";

/**
 * In-page confirmation (rule A10): plain text and two named buttons, never
 * window.confirm(). Optionally asks the person to type a word (for example a
 * slug) before the confirm button works.
 */
export function ConfirmDialog({
  triggerLabel,
  triggerTestId,
  title,
  confirmLabel,
  confirmTestId,
  action,
  hidden,
  requireText,
  danger = true,
  children,
}: {
  triggerLabel: string;
  triggerTestId?: string;
  title: string;
  confirmLabel: string;
  confirmTestId?: string;
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  hidden: Record<string, string>;
  /** When set, the person must type this exact text to confirm. */
  requireText?: string;
  danger?: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const typedId = useId();
  const [typed, setTyped] = useState("");
  const [state, formAction] = useActionState(action, idle);

  useEffect(() => {
    if (state.status === "success") ref.current?.close();
  }, [state]);

  const blocked = requireText !== undefined && typed.trim() !== requireText;

  return (
    <>
      <Button
        type="button"
        variant={danger ? "destructive" : "outline"}
        className="h-9 px-4"
        data-testid={triggerTestId}
        onClick={() => ref.current?.showModal()}
      >
        {triggerLabel}
      </Button>
      {state.status === "success" && (
        <div className="mt-3">
          <StatusBanner state={state} />
        </div>
      )}

      <dialog
        ref={ref}
        aria-labelledby={titleId}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/40"
      >
        <form action={formAction} className="space-y-4 p-5 sm:p-6">
          <h2 id={titleId} className="text-lg font-semibold">
            {title}
          </h2>
          <div className="space-y-2 text-sm text-muted-foreground">{children}</div>

          {Object.entries(hidden).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}

          {requireText !== undefined && (
            <div>
              <Label htmlFor={typedId} className="mb-1.5">
                Type <span className="font-mono text-foreground">{requireText}</span> to confirm
              </Label>
              <Input
                id={typedId}
                name="confirm_text"
                autoComplete="off"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                className="h-9"
              />
            </div>
          )}

          {state.status === "error" && <StatusBanner state={state} />}

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Button type="button" variant="outline" className="h-9 px-4" onClick={() => ref.current?.close()}>
              Cancel
            </Button>
            {blocked ? (
              // A disabled submit button stops Enter in the text field from submitting the form.
              <Button type="submit" variant={danger ? "destructive" : "default"} className="h-9 px-4" disabled aria-disabled>
                {confirmLabel}
              </Button>
            ) : (
              <SubmitButton variant={danger ? "danger" : "primary"} testId={confirmTestId}>
                {confirmLabel}
              </SubmitButton>
            )}
          </div>
        </form>
      </dialog>
    </>
  );
}
