"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Picker } from "@/components/admin/editor/Picker";
import { AVAILABILITY_TYPES } from "@/lib/movies";
import { searchSources, type PickerItem } from "../pickers";

export type AvailabilityValue = {
  id?: string;
  platform_id: string;
  type: string;
  region: string;
  title_url: string;
  verified_on: string;
  source: PickerItem | null;
  is_live: boolean;
};
type Row = AvailabilityValue & { key: number };

let nextKey = 1;

/** PRD 8.5 section 5: where to watch. Editors can't delete saved rows (RLS), only untick Live. */
export function AvailabilityRows({
  initial,
  errors,
  platforms,
  today,
  canDeleteSaved,
}: {
  initial: AvailabilityValue[];
  errors: Record<string, string>;
  platforms: { id: string; name: string }[];
  today: string;
  canDeleteSaved: boolean;
}) {
  const [rows, setRows] = useState<Row[]>(() => initial.map((r) => ({ ...r, key: nextKey++ })));
  const update = (key: number, patch: Partial<AvailabilityValue>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  return (
    <div className="space-y-4">
      {rows.length === 0 && <p className="text-sm text-muted-foreground">No platforms yet.</p>}
      {rows.map((row, i) => {
        const n = (f: string) => `availability[${i}].${f}`;
        const id = (f: string) => `avail-${row.key}-${f}`;
        const err = (f: string) => errors[n(f)];
        const canRemove = !row.id || canDeleteSaved;
        return (
          <fieldset key={row.key} className="space-y-4 rounded-lg border p-4">
            <legend className="px-1 text-sm font-semibold">Where to watch {i + 1}</legend>
            {row.id && <input type="hidden" name={n("id")} value={row.id} />}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor={id("type")} className="mb-1.5">
                  Type<span className="text-destructive" aria-hidden="true">*</span>
                </Label>
                <NativeSelect id={id("type")} name={n("type")} value={row.type} onChange={(e) => update(row.key, { type: e.target.value })} className="w-full [&>select]:h-9 [&>select]:bg-background">
                  <NativeSelectOption value="">Choose a type</NativeSelectOption>
                  {AVAILABILITY_TYPES.map((t) => (
                    <NativeSelectOption key={t.value} value={t.value}>
                      {t.label}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                {err("type") && <p className="mt-1.5 text-sm text-destructive">{err("type")}</p>}
              </div>
              {row.type !== "theatre" && (
                <div>
                  <Label htmlFor={id("platform_id")} className="mb-1.5">
                    Platform<span className="text-destructive" aria-hidden="true">*</span>
                  </Label>
                  <NativeSelect
                    id={id("platform_id")}
                    name={n("platform_id")}
                    value={row.platform_id}
                    onChange={(e) => update(row.key, { platform_id: e.target.value })}
                    className="w-full [&>select]:h-9 [&>select]:bg-background"
                  >
                    <NativeSelectOption value="">Choose a platform</NativeSelectOption>
                    {platforms.map((p) => (
                      <NativeSelectOption key={p.id} value={p.id}>
                        {p.name}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                  {err("platform_id") && <p className="mt-1.5 text-sm text-destructive">{err("platform_id")}</p>}
                </div>
              )}
              <div>
                <Label htmlFor={id("region")} className="mb-1.5">
                  Region
                </Label>
                <Input id={id("region")} name={n("region")} value={row.region} maxLength={2} onChange={(e) => update(row.key, { region: e.target.value })} className="h-9 bg-background uppercase" />
                <p className="mt-1.5 text-xs text-muted-foreground">Two-letter code. IN is India.</p>
                {err("region") && <p className="text-sm text-destructive">{err("region")}</p>}
              </div>
              <div>
                <Label htmlFor={id("verified_on")} className="mb-1.5">
                  Verified on<span className="text-destructive" aria-hidden="true">*</span>
                </Label>
                <Input id={id("verified_on")} name={n("verified_on")} inputMode="numeric" placeholder="YYYY-MM-DD" value={row.verified_on} onChange={(e) => update(row.key, { verified_on: e.target.value })} className="h-9 bg-background" />
                <p className="mt-1.5 text-xs text-muted-foreground">Format YYYY-MM-DD</p>
                {err("verified_on") && <p className="text-sm text-destructive">{err("verified_on")}</p>}
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor={id("title_url")} className="mb-1.5">
                  URL to the title on the platform
                </Label>
                <Input id={id("title_url")} name={n("title_url")} type="url" inputMode="url" placeholder="https://" value={row.title_url} onChange={(e) => update(row.key, { title_url: e.target.value })} className="h-9 bg-background" />
                <p className="mt-1.5 text-xs text-muted-foreground">Optional. Must be on the platform&apos;s own domain.</p>
                {err("title_url") && <p className="text-sm text-destructive">{err("title_url")}</p>}
              </div>
              <div className="sm:col-span-2">
                <Picker
                  label="Source"
                  name={n("source_id")}
                  search={searchSources}
                  value={row.source}
                  onSelect={(source) => update(row.key, { source })}
                  error={err("source_id")}
                  placeholder="Publisher or part of the URL"
                  hint="Optional. Pick from the source library (add new sources in Sources)."
                />
              </div>
              <div className="flex items-center gap-2.5 sm:col-span-2">
                <input
                  id={id("is_live")}
                  name={n("is_live")}
                  type="checkbox"
                  checked={row.is_live}
                  onChange={(e) => update(row.key, { is_live: e.target.checked })}
                  className="size-4 rounded border-input accent-primary"
                />
                <Label htmlFor={id("is_live")} className="font-normal">
                  Live (show on the public page)
                </Label>
              </div>
            </div>
            {canRemove ? (
              <Button type="button" variant="ghost" className="h-8 px-3 text-destructive hover:text-destructive" onClick={() => setRows((rs) => rs.filter((r) => r.key !== row.key))}>
                Remove<span className="sr-only"> where to watch {i + 1}</span>
              </Button>
            ) : (
              <p className="text-xs text-muted-foreground">Only admins can remove saved rows. Untick Live to hide it.</p>
            )}
          </fieldset>
        );
      })}
      <Button
        type="button"
        variant="outline"
        className="h-9 px-4"
        onClick={() => setRows((rs) => [...rs, { key: nextKey++, platform_id: "", type: "", region: "IN", title_url: "", verified_on: today, source: null, is_live: false }])}
      >
        Add platform
      </Button>
    </div>
  );
}
