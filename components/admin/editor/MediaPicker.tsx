"use client";

import { useState } from "react";
import { searchMedia, type PickerItem } from "@/app/admin/(panel)/pickers";
import { Picker } from "./Picker";

/** Media picker: search the library by alt text, file name, caption or credit. */
export function MediaPicker({
  label,
  name,
  initial,
  error,
  hint,
}: {
  label: string;
  name: string;
  initial: PickerItem | null;
  error?: string;
  hint?: string;
}) {
  const [value, setValue] = useState<PickerItem | null>(initial);
  return (
    <div>
      <Picker
        label={label}
        name={name}
        search={searchMedia}
        value={value}
        onSelect={setValue}
        error={error}
        placeholder="Alt text, file name or credit. Press Search to see the latest."
        emptyText="No images match. Upload one in the Media library first."
        hint={hint}
      />
      <p className="mt-1.5 text-xs text-muted-foreground">
        New image?{" "}
        <a href="/admin/media/new" target="_blank" rel="noopener" className="underline underline-offset-4">
          Upload it in the Media library
        </a>{" "}
        (opens a new tab), then search for it here.
      </p>
    </div>
  );
}
