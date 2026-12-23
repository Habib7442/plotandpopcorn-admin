"use client";

import { useState } from "react";
import { CheckboxField, SelectField, TextField } from "@/components/admin/Field";
import { MEDIA_ORIGINS } from "@/lib/media";

export type MediaFieldValues = {
  alt_text: string;
  origin: string;
  ai_generated: boolean;
  depicts_real_person: boolean;
  credit: string;
  license_note: string;
  license_url: string;
  caption: string;
};

export const MEDIA_LABELS: Record<string, string> = {
  file: "Image file",
  use: "Used for",
  alt_text: "Alt text",
  origin: "Image origin",
  ai_generated: "Made with AI",
  depicts_real_person: "Shows a real person's likeness",
  credit: "Credit",
  license_note: "Licence or permission note",
  license_url: "Licence URL",
  caption: "Caption",
};

/**
 * The metadata fields of the media form (PRD 8.17). There is deliberately no
 * "I own the rights" box and no "found online" origin.
 */
export function MediaFields({
  initial,
  errors,
}: {
  initial: MediaFieldValues;
  errors: Record<string, string>;
}) {
  const [origin, setOrigin] = useState(initial.origin);
  const creditNeeded = origin === "licensed" || origin === "press_kit";

  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <TextField
          label={MEDIA_LABELS.alt_text}
          name="alt_text"
          required
          maxLength={125}
          defaultValue={initial.alt_text}
          error={errors.alt_text}
          hint="Describe what the image shows, in 10 to 125 characters."
        />
      </div>
      <div>
        <SelectField
          onValueChange={setOrigin}
          label={MEDIA_LABELS.origin}
          name="origin"
          required
          defaultValue={initial.origin}
          error={errors.origin}
          options={[{ value: "", label: "Choose where it comes from" }, ...MEDIA_ORIGINS]}
        />
      </div>
      <TextField
        label={creditNeeded ? `${MEDIA_LABELS.credit} (required)` : MEDIA_LABELS.credit}
        name="credit"
        maxLength={120}
        defaultValue={initial.credit}
        error={errors.credit}
        hint="Required for Licensed and Studio press kit."
      />
      <div className="sm:col-span-2">
        <TextField
          label={origin === "licensed" ? `${MEDIA_LABELS.license_note} (required)` : MEDIA_LABELS.license_note}
          name="license_note"
          maxLength={300}
          defaultValue={initial.license_note}
          error={errors.license_note}
          hint="Required for Licensed: who granted it and on what terms."
        />
      </div>
      <TextField label={MEDIA_LABELS.license_url} name="license_url" type="url" inputMode="url" defaultValue={initial.license_url} error={errors.license_url} />
      <TextField label={MEDIA_LABELS.caption} name="caption" maxLength={200} defaultValue={initial.caption} error={errors.caption} />
      <div className="space-y-3 sm:col-span-2">
        <CheckboxField label={MEDIA_LABELS.ai_generated} name="ai_generated" defaultChecked={initial.ai_generated} error={errors.ai_generated} />
        <CheckboxField
          label={MEDIA_LABELS.depicts_real_person}
          name="depicts_real_person"
          defaultChecked={initial.depicts_real_person}
          error={errors.depicts_real_person}
          hint="AI images of real people are not allowed."
        />
      </div>
    </div>
  );
}
