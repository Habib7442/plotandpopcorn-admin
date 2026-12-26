"use client";

import { useActionState } from "react";
import { CheckboxField, TextAreaField } from "@/components/admin/Field";
import { StatusBanner } from "@/components/admin/StatusBanner";
import { SubmitButton } from "@/components/admin/SubmitButton";
import { idle } from "@/lib/form";
import { saveCorrection } from "./actions";

const LABELS = { note: "Note", is_public: "Show on the public site" };

export function CorrectionForm({ initial }: { initial: { id: string; note: string; is_public: boolean } }) {
  const [state, action] = useActionState(saveCorrection, idle);
  const v = state.values;
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-6" noValidate>
      <input type="hidden" name="id" value={initial.id} />
      <StatusBanner state={state} labels={LABELS} />
      <TextAreaField
        label={LABELS.note}
        name="note"
        required
        rows={4}
        maxLength={300}
        defaultValue={v?.note ?? initial.note}
        error={e.note}
        hint="What was wrong and what it says now. Readers see this under the page and on /corrections."
      />
      <CheckboxField
        label={LABELS.is_public}
        name="is_public"
        defaultChecked={v ? v.is_public === "on" : initial.is_public}
        error={e.is_public}
        hint="Untick to hide a note that was added by mistake. It stays here for the record."
      />
      <div className="flex flex-wrap gap-2 border-t pt-5">
        <SubmitButton testId="save-correction" pendingText="Saving…">
          Update
        </SubmitButton>
      </div>
    </form>
  );
}
