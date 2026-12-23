"use client";

import { CheckboxField, SelectField, TextAreaField, TextField } from "@/components/admin/Field";
import type { PickerItem } from "@/app/admin/(panel)/pickers";
import { MediaPicker } from "./MediaPicker";

export type SeoValues = {
  seo_title: string;
  meta_description: string;
  og_image: PickerItem | null;
  canonical_url: string;
  schema_type: string;
  noindex: boolean;
};

export const SEO_LABELS = {
  seo_title: "SEO title",
  meta_description: "Meta description",
  og_image_id: "Social share image",
  canonical_url: "Canonical URL",
  schema_type: "Schema type",
  noindex: "Hide from search engines (noindex)",
};

/** Common SEO block (PRD 8). */
export function SeoFields({
  values,
  errors,
  schemaOptions,
}: {
  values: SeoValues;
  errors: Record<string, string>;
  schemaOptions: string[];
}) {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <TextField label={SEO_LABELS.seo_title} name="seo_title" maxLength={60} defaultValue={values.seo_title} error={errors.seo_title} hint="Optional. Falls back to the title." />
      </div>
      <div className="sm:col-span-2">
        <TextAreaField
          label={SEO_LABELS.meta_description}
          name="meta_description"
          maxLength={160}
          rows={2}
          defaultValue={values.meta_description}
          error={errors.meta_description}
          hint="50 to 160 characters works best."
        />
      </div>
      <div className="sm:col-span-2">
        <MediaPicker label={SEO_LABELS.og_image_id} name="og_image_id" initial={values.og_image} error={errors.og_image_id} hint="Optional. Falls back to the cover or poster." />
      </div>
      <TextField label={SEO_LABELS.canonical_url} name="canonical_url" type="url" inputMode="url" defaultValue={values.canonical_url} error={errors.canonical_url} hint="Optional, https only. Leave empty for this page's own URL." />
      <SelectField
        label={SEO_LABELS.schema_type}
        name="schema_type"
        defaultValue={values.schema_type}
        error={errors.schema_type}
        options={schemaOptions.map((s) => ({ value: s, label: s }))}
      />
      <div className="sm:col-span-2">
        <CheckboxField label={SEO_LABELS.noindex} name="noindex" defaultChecked={values.noindex} error={errors.noindex} />
      </div>
    </div>
  );
}
