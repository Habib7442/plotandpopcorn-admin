"use client";

import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBanner } from "@/components/admin/StatusBanner";
import { MediaFields, MEDIA_LABELS } from "@/components/admin/MediaFields";
import { ALLOWED_TYPES, MAX_BYTES } from "@/lib/media";
import type { FormState } from "@/lib/form";
import { searchMedia, type PickerItem } from "@/app/admin/(panel)/pickers";
import { uploadMediaInline } from "@/app/admin/(panel)/media/actions";
import { Picker } from "./Picker";

const EMPTY_MEDIA = { alt_text: "", origin: "", ai_generated: false, depicts_real_person: false, credit: "", license_note: "", license_url: "", caption: "" };

/**
 * Cover image (PRD 8.3 section 5): pick from the library, or **Upload new**
 * with the labelled native file input "Cover image file" (rule A6). The
 * upload runs on its own; the editor form never sends the file.
 */
export function CoverField({ initial, error }: { initial: PickerItem | null; error?: string }) {
  const [value, setValue] = useState<PickerItem | null>(initial);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<FormState>({ status: "idle" });
  const [pending, start] = useTransition();
  const [formKey, setFormKey] = useState(0);
  const panel = useRef<HTMLDivElement>(null);

  function upload() {
    const root = panel.current;
    if (!root) return;
    const fd = new FormData();
    for (const el of root.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input[name], select[name], textarea[name]")) {
      if (el instanceof HTMLInputElement && el.type === "file") {
        const file = el.files?.[0];
        if (file) fd.set(el.name, file);
      } else if (el instanceof HTMLInputElement && el.type === "checkbox") {
        if (el.checked) fd.set(el.name, "on");
      } else {
        fd.set(el.name, el.value);
      }
    }
    const file = fd.get("cover_file");
    if (file instanceof File) {
      if (file.size > MAX_BYTES) return setState({ status: "error", message: "Please fix the errors below.", fieldErrors: { cover_file: "The file is larger than 5 MB" } });
      if (!(ALLOWED_TYPES as readonly string[]).includes(file.type)) return setState({ status: "error", message: "Please fix the errors below.", fieldErrors: { cover_file: "Use a JPEG, PNG or WebP image" } });
    }
    start(async () => {
      const res = await uploadMediaInline(fd);
      if (!res.ok) return setState(res.state);
      setValue(res.item);
      setOpen(false);
      setFormKey((k) => k + 1);
      setState({ status: "success", message: res.existing ? "This image was already in the library, so it's now selected." : "Uploaded and selected as the cover." });
    });
  }

  const e = state.fieldErrors ?? {};
  return (
    <div className="space-y-4">
      <Picker
        label="Cover image"
        name="cover_media_id"
        search={searchMedia}
        value={value}
        onSelect={setValue}
        error={error}
        placeholder="Alt text, file name or credit. Press Search to see the latest."
        emptyText="No images match. Use Upload new."
        hint="A cover (with alt text) or a top embed is needed to publish."
      />
      {state.status !== "idle" && <StatusBanner state={state} labels={{ ...MEDIA_LABELS, cover_file: "Cover image file" }} />}
      {!open ? (
        <Button type="button" variant="outline" className="h-9 px-4" onClick={() => setOpen(true)} data-testid="upload-new-cover">
          Upload new
        </Button>
      ) : (
        <div ref={panel} key={formKey} role="group" aria-labelledby="cover-upload-title" className="space-y-5 rounded-lg border border-dashed p-4">
          <h3 id="cover-upload-title" className="text-sm font-semibold">
            Upload a new cover image
          </h3>
          <input type="hidden" name="use" value="cover" />
          <div>
            <Label htmlFor="cover_file" className="mb-1.5">
              Cover image file<span className="text-destructive" aria-hidden="true">*</span>
            </Label>
            <Input id="cover_file" name="cover_file" type="file" accept="image/jpeg,image/png,image/webp" aria-invalid={e.cover_file ? true : undefined} className="h-9 bg-background py-1.5" />
            <p className="mt-1.5 text-xs text-muted-foreground">JPEG, PNG or WebP, up to 5 MB, at least 1200 px wide.</p>
            {e.cover_file && <p className="mt-1.5 text-sm text-destructive">{e.cover_file}</p>}
          </div>
          <MediaFields initial={EMPTY_MEDIA} errors={e} />
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="h-9 px-4" disabled={pending} onClick={upload} data-testid="upload-cover">
              {pending ? "Uploading…" : "Upload and select"}
            </Button>
            <Button type="button" variant="ghost" className="h-9 px-4" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
