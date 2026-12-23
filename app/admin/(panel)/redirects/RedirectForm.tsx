"use client";

import { useActionState } from "react";
import { SelectField, TextField } from "@/components/admin/Field";
import { StatusBanner } from "@/components/admin/StatusBanner";
import { SubmitButton } from "@/components/admin/SubmitButton";
import { idle } from "@/lib/form";
import { saveRedirect } from "./actions";

const LABELS = { from_path: "From path", to_path: "To path", code: "Code" };

export function RedirectForm({ initial, saved }: { initial: { id?: string; from_path: string; to_path: string; code: string }; saved?: boolean }) {
  const [state, action] = useActionState(saveRedirect, saved ? { status: "success" as const, message: "Redirect saved." } : idle);
  const v = { ...initial, ...state.values };
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-6" noValidate>
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <StatusBanner state={state} labels={LABELS} />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField label={LABELS.from_path} name="from_path" required defaultValue={v.from_path} error={e.from_path} placeholder="/news/old-slug" hint="The old address on the public site, starting with /." />
        <TextField label={LABELS.to_path} name="to_path" defaultValue={v.to_path} error={e.to_path} placeholder="/news/new-slug" hint="Needed for 301. Leave empty for 410." />
        <SelectField
          label={LABELS.code}
          name="code"
          defaultValue={v.code}
          error={e.code}
          options={[
            { value: "301", label: "301: moved permanently" },
            { value: "410", label: "410: gone" },
          ]}
        />
      </div>
      <div className="flex flex-wrap gap-2 border-t pt-5">
        <SubmitButton testId="save-redirect" pendingText="Saving…">
          {initial.id ? "Update" : "Save redirect"}
        </SubmitButton>
      </div>
    </form>
  );
}
