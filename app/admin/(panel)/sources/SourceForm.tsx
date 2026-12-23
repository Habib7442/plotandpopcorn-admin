"use client";

import { useActionState } from "react";
import { SelectField, TextAreaField, TextField } from "@/components/admin/Field";
import { StatusBanner } from "@/components/admin/StatusBanner";
import { SubmitButton } from "@/components/admin/SubmitButton";
import { idle } from "@/lib/form";
import { SOURCE_TYPES } from "@/lib/sources";
import { saveSource } from "./actions";

export type SourceValues = {
  id?: string;
  url: string;
  publisher: string;
  page_title: string;
  source_type: string;
  notes: string;
  archived_url: string;
};

const LABELS = {
  url: "Source URL",
  publisher: "Publisher",
  page_title: "Page title",
  source_type: "Source type",
  notes: "Notes (internal)",
  archived_url: "Archived copy URL",
};

export function SourceForm({ initial, saved }: { initial: SourceValues; saved?: boolean }) {
  const [state, action] = useActionState(saveSource, saved ? { status: "success" as const, message: "Source saved." } : idle);
  const v = { ...initial, ...state.values };
  const e = state.fieldErrors ?? {};

  return (
    <form action={action} className="space-y-6" noValidate>
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <StatusBanner state={state} labels={LABELS} />

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <TextField
            label={LABELS.url}
            name="url"
            type="url"
            inputMode="url"
            required
            defaultValue={v.url}
            error={e.url}
            placeholder="https://"
            hint="https only. Tracking parameters (utm_…) and #anchors are removed so each page is stored once."
          />
        </div>
        <TextField label={LABELS.publisher} name="publisher" required maxLength={80} defaultValue={v.publisher} error={e.publisher} hint='For example "Sacnilk" or "Red Chillies Entertainment (official X)".' />
        <SelectField
          label={LABELS.source_type}
          name="source_type"
          required
          defaultValue={v.source_type}
          error={e.source_type}
          options={[{ value: "", label: "Choose a type" }, ...SOURCE_TYPES]}
          hint="Fan pages and unofficial accounts are not valid sources."
        />
        <div className="sm:col-span-2">
          <TextField label={LABELS.page_title} name="page_title" maxLength={300} defaultValue={v.page_title} error={e.page_title} />
        </div>
        <div className="sm:col-span-2">
          <TextField
            label={LABELS.archived_url}
            name="archived_url"
            type="url"
            inputMode="url"
            defaultValue={v.archived_url}
            error={e.archived_url}
            hint="Optional, for example a web.archive.org copy."
          />
        </div>
        <div className="sm:col-span-2">
          <TextAreaField label={LABELS.notes} name="notes" maxLength={1000} defaultValue={v.notes} error={e.notes} hint="Never shown publicly, but don't store anything sensitive here." />
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-t pt-5">
        <SubmitButton testId="save-source" pendingText="Saving…">
          {initial.id ? "Update" : "Save source"}
        </SubmitButton>
      </div>
    </form>
  );
}
