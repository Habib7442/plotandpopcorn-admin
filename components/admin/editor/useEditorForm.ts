"use client";

import { useActionState, useTransition, type FormEvent, type KeyboardEvent } from "react";
import { idle, type FormState } from "@/lib/form";

/**
 * Editor forms submit through onSubmit instead of <form action>, so React
 * does not reset every field after a save (big editors keep what was typed).
 * The pressed button's name/value (intent) is sent with the form data.
 */
export function useEditorForm(action: (prev: FormState, formData: FormData) => Promise<FormState>, initial: FormState = idle) {
  const [state, dispatch, actionPending] = useActionState(action, initial);
  const [transitionPending, startTransition] = useTransition();

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const fd = new FormData(e.currentTarget, submitter);
    stripFiles(fd);
    startTransition(() => dispatch(fd));
  }

  /** Submits the form with a given intent (used by autosave). */
  function submitIntent(form: HTMLFormElement, intent: string) {
    const fd = new FormData(form);
    stripFiles(fd);
    fd.set("intent", intent);
    startTransition(() => dispatch(fd));
  }

  /**
   * Enter in a text field must not "press" the first submit button (on a post
   * that could be Revoke preview links). Saving always uses a named button.
   */
  function onKeyDown(e: KeyboardEvent<HTMLFormElement>) {
    const t = e.target as HTMLElement;
    if (e.key === "Enter" && t instanceof HTMLInputElement && !["submit", "button", "checkbox", "radio", "file"].includes(t.type)) {
      e.preventDefault();
    }
  }

  return { state, onSubmit, onKeyDown, submitIntent, pending: actionPending || transitionPending };
}

/** Inline uploads send their file on their own; a save never re-sends it. */
function stripFiles(fd: FormData) {
  for (const [key, value] of [...fd.entries()]) {
    if (value instanceof File) fd.delete(key);
  }
}
