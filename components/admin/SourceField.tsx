"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { SelectField, TextField } from "@/components/admin/Field";
import { Picker } from "@/components/admin/editor/Picker";
import { searchSources, type PickerItem } from "@/app/admin/(panel)/pickers";
import { SOURCE_TYPES, sourceTypeLabel } from "@/lib/sources";

/**
 * Source picker with an inline **New source** form (PRD 8.8, 8.10). Sends
 * `source_id`, or `new_source_url`, `new_source_publisher`, `new_source_type`.
 */
export function SourceField({
  label = "Source",
  initial,
  errors,
  values,
  allowedTypes,
  hint,
  required,
}: {
  label?: string;
  initial: PickerItem | null;
  errors: Record<string, string>;
  values?: Record<string, string>;
  allowedTypes?: readonly string[];
  hint?: string;
  required?: boolean;
}) {
  const startNew = Boolean(values?.new_source_url || values?.new_source_publisher);
  const [picked, setPicked] = useState<PickerItem | null>(startNew ? null : initial);
  const [adding, setAdding] = useState(startNew);
  const types = SOURCE_TYPES.filter((t) => !allowedTypes || allowedTypes.includes(t.value));

  const search = async (q: string) => {
    const items = await searchSources(q);
    return items.map((i) => ({ ...i, detail: `${sourceTypeLabel(i.meta?.source_type ?? "")} · ${i.detail ?? ""}` }));
  };

  if (adding) {
    return (
      <fieldset className="space-y-4 rounded-xl border p-4">
        <legend className="px-1 text-sm font-medium">New source</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Source URL" name="new_source_url" required defaultValue={values?.new_source_url ?? ""} error={errors.new_source_url} placeholder="https://" inputMode="url" />
          <TextField label="Publisher" name="new_source_publisher" required defaultValue={values?.new_source_publisher ?? ""} error={errors.new_source_publisher} placeholder="Sacnilk" />
          <SelectField
            label="Source type"
            name="new_source_type"
            required
            defaultValue={values?.new_source_type ?? ""}
            error={errors.new_source_type}
            options={[{ value: "", label: "Choose a type" }, ...types]}
          />
        </div>
        <Button type="button" variant="ghost" className="h-8 px-3" onClick={() => setAdding(false)}>
          Pick from the library instead
        </Button>
      </fieldset>
    );
  }

  return (
    <div className="space-y-2">
      <Picker label={label} name="source_id" search={search} value={picked} onSelect={setPicked} error={errors.source_id} hint={hint} required={required} placeholder="Publisher or part of the URL" />
      {!picked && (
        <Button type="button" variant="outline" className="h-8 px-3" onClick={() => setAdding(true)}>
          New source
        </Button>
      )}
    </div>
  );
}
