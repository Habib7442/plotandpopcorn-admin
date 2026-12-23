"use client";

import { useActionState, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/admin/Field";
import { StatusBanner } from "@/components/admin/StatusBanner";
import { SubmitButton } from "@/components/admin/SubmitButton";
import { MEDIA_LABELS, MediaFields, type MediaFieldValues } from "@/components/admin/MediaFields";
import { idle, type FormState } from "@/lib/form";
import { ALLOWED_TYPES, MAX_BYTES, MEDIA_USES } from "@/lib/media";
import { updateMediaAction, uploadMediaAction } from "./actions";

const EMPTY: MediaFieldValues = {
  alt_text: "",
  origin: "",
  ai_generated: false,
  depicts_real_person: false,
  credit: "",
  license_note: "",
  license_url: "",
  caption: "",
};

function fromValues(base: MediaFieldValues, values?: Record<string, string>): MediaFieldValues {
  if (!values) return base;
  // Unticked checkboxes are absent from the form data, so read them as booleans.
  return { ...base, ...values, ai_generated: values.ai_generated === "on", depicts_real_person: values.depicts_real_person === "on" };
}

/** PRD 8.17 upload form: a visible, labelled native file input (rule A6). */
export function MediaUploadForm() {
  const [state, action] = useActionState(uploadMediaAction, idle);
  const [clientError, setClientError] = useState<FormState | null>(null);
  const shown = clientError ?? state;
  const e = shown.fieldErrors ?? {};

  function checkFile(form: HTMLFormElement): FormState | null {
    const input = form.elements.namedItem("file") as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!file) return null; // the server reports the missing file with the other fields
    if (file.size > MAX_BYTES) return { status: "error", message: "Please fix the errors below.", fieldErrors: { file: "The file is larger than 5 MB" } };
    if (!(ALLOWED_TYPES as readonly string[]).includes(file.type)) {
      return { status: "error", message: "Please fix the errors below.", fieldErrors: { file: "Use a JPEG, PNG or WebP image" } };
    }
    return null;
  }

  return (
    <form
      action={action}
      className="space-y-6"
      noValidate
      onSubmit={(ev) => {
        // Big files never reach the server (it would refuse them with a less helpful error).
        const problem = checkFile(ev.currentTarget);
        setClientError(problem);
        if (problem) ev.preventDefault();
      }}
    >
      <StatusBanner state={shown} labels={MEDIA_LABELS} />

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <Label htmlFor="file" className="mb-1.5">
            {MEDIA_LABELS.file}
            <span className="text-destructive" aria-hidden="true">*</span>
          </Label>
          <Input
            id="file"
            name="file"
            type="file"
            required
            accept="image/jpeg,image/png,image/webp"
            aria-invalid={e.file ? true : undefined}
            aria-describedby={`file-hint${e.file ? " file-error" : ""}`}
            className="h-9 bg-background py-1.5"
          />
          <p id="file-hint" className="mt-1.5 text-xs text-muted-foreground">
            JPEG, PNG or WebP, up to 5 MB.
          </p>
          {e.file && (
            <p id="file-error" className="mt-1 text-sm text-destructive">
              {e.file}
            </p>
          )}
        </div>
        <SelectField
          label={MEDIA_LABELS.use}
          name="use"
          required
          defaultValue={shown.values?.use ?? "cover"}
          error={e.use}
          options={MEDIA_USES.map((u) => ({ value: u.value, label: u.label }))}
        />
      </div>

      <MediaFields initial={fromValues(EMPTY, shown.values)} errors={e} />

      <div className="flex flex-wrap gap-2 border-t pt-5">
        <SubmitButton testId="upload-media" pendingText="Uploading…">
          Upload image
        </SubmitButton>
      </div>
    </form>
  );
}

export function MediaEditForm({ id, initial, uploaded }: { id: string; initial: MediaFieldValues; uploaded?: boolean }) {
  const [state, action] = useActionState(
    updateMediaAction,
    uploaded ? ({ status: "success", message: "Image uploaded." } as FormState) : idle,
  );
  return (
    <form action={action} className="space-y-6" noValidate>
      <input type="hidden" name="id" value={id} />
      <StatusBanner state={state} labels={MEDIA_LABELS} />
      <MediaFields initial={fromValues(initial, state.values)} errors={state.fieldErrors ?? {}} />
      <div className="flex flex-wrap gap-2 border-t pt-5">
        <SubmitButton testId="save-media" pendingText="Saving…">
          Update
        </SubmitButton>
      </div>
    </form>
  );
}
