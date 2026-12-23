"use client";

import { TextField } from "@/components/admin/Field";
import { linkFieldName, OFFICIAL_LINKS, type OfficialLinkKey } from "@/lib/admin/links";

/** Official links as fixed labelled fields named official_links.{key}. */
export function OfficialLinkFields({
  keys,
  values,
  errors,
}: {
  keys: readonly OfficialLinkKey[];
  values: Record<string, string>;
  errors: Record<string, string>;
}) {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      {keys.map((k) => (
        <TextField
          key={k}
          label={OFFICIAL_LINKS[k].label}
          name={linkFieldName(k)}
          type="url"
          inputMode="url"
          placeholder="https://"
          defaultValue={values[k] ?? ""}
          error={errors[linkFieldName(k)]}
        />
      ))}
    </div>
  );
}
