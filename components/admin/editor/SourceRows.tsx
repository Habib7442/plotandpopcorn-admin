"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { SOURCE_TYPES } from "@/lib/sources";
import { searchSources } from "@/app/admin/(panel)/pickers";
import { Picker } from "./Picker";

export type SourceRowValue = {
  id?: string;
  source_id?: string;
  url: string;
  publisher: string;
  source_type: string;
  claim: string;
  checked_on: string;
  field?: string;
};

type Row = SourceRowValue & { key: number };

let nextKey = 1;

/**
 * Repeating source rows (PRD 8.3 section 6, 8.5 section 8). Inputs are named
 * `${prefix}[i].url` etc., and each row is a fieldset called "Source N".
 */
export function SourceRows({
  prefix = "sources",
  initial,
  errors,
  today,
  fieldOptions,
  emptyNote,
}: {
  prefix?: string;
  initial: SourceRowValue[];
  errors: Record<string, string>;
  today: string;
  /** Movies: what fact the source supports (Release date, Cast…). */
  fieldOptions?: { value: string; label: string }[];
  emptyNote?: string;
}) {
  const [rows, setRows] = useState<Row[]>(() => initial.map((r) => ({ ...r, key: nextKey++ })));
  const [picking, setPicking] = useState<number | null>(null);

  function update(key: number, patch: Partial<SourceRowValue>) {
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }
  function add() {
    setRows((rs) => [...rs, { key: nextKey++, url: "", publisher: "", source_type: "", claim: "", checked_on: today, field: fieldOptions ? "" : undefined }]);
  }
  function remove(key: number) {
    setRows((rs) => rs.filter((r) => r.key !== key));
  }
  function move(key: number, by: -1 | 1) {
    setRows((rs) => {
      const i = rs.findIndex((r) => r.key === key);
      const j = i + by;
      if (i < 0 || j < 0 || j >= rs.length) return rs;
      const copy = [...rs];
      [copy[i], copy[j]] = [copy[j], copy[i]];
      return copy;
    });
  }

  return (
    <div className="space-y-4">
      {rows.length === 0 && <p className="text-sm text-muted-foreground">{emptyNote ?? "No sources yet."}</p>}
      {rows.map((row, i) => {
        const n = (f: string) => `${prefix}[${i}].${f}`;
        const id = (f: string) => `${prefix}-${row.key}-${f}`;
        const err = (f: string) => errors[n(f)];
        return (
          <fieldset key={row.key} className="space-y-4 rounded-lg border p-4">
            <legend className="px-1 text-sm font-semibold">Source {i + 1}</legend>
            {row.id && <input type="hidden" name={n("id")} value={row.id} />}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label htmlFor={id("url")} className="mb-1.5">
                  Source URL<span className="text-destructive" aria-hidden="true">*</span>
                </Label>
                <Input
                  id={id("url")}
                  name={n("url")}
                  type="url"
                  inputMode="url"
                  placeholder="https://"
                  value={row.url}
                  onChange={(e) => update(row.key, { url: e.target.value, source_id: undefined })}
                  aria-invalid={err("url") ? true : undefined}
                  className="h-9 bg-background"
                />
                {row.source_id && (
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    In the source library.{" "}
                    <Link href={`/admin/sources/${row.source_id}`} className="underline underline-offset-4">
                      Open source
                    </Link>
                  </p>
                )}
                {err("url") && <p className="mt-1.5 text-sm text-destructive">{err("url")}</p>}
              </div>

              <div>
                <Label htmlFor={id("publisher")} className="mb-1.5">
                  Publisher<span className="text-destructive" aria-hidden="true">*</span>
                </Label>
                <Input
                  id={id("publisher")}
                  name={n("publisher")}
                  value={row.publisher}
                  maxLength={80}
                  onChange={(e) => update(row.key, { publisher: e.target.value })}
                  aria-invalid={err("publisher") ? true : undefined}
                  className="h-9 bg-background"
                />
                <p className="mt-1.5 text-xs text-muted-foreground">For example &quot;Sacnilk&quot;. Used when the URL is new to the library.</p>
                {err("publisher") && <p className="mt-1.5 text-sm text-destructive">{err("publisher")}</p>}
              </div>

              <div>
                <Label htmlFor={id("source_type")} className="mb-1.5">
                  Source type<span className="text-destructive" aria-hidden="true">*</span>
                </Label>
                <NativeSelect
                  id={id("source_type")}
                  name={n("source_type")}
                  value={row.source_type}
                  onChange={(e) => update(row.key, { source_type: e.target.value })}
                  aria-invalid={err("source_type") ? true : undefined}
                  className="w-full [&>select]:h-9 [&>select]:bg-background"
                >
                  <NativeSelectOption value="">Choose a type</NativeSelectOption>
                  {SOURCE_TYPES.map((t) => (
                    <NativeSelectOption key={t.value} value={t.value}>
                      {t.label}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                {err("source_type") && <p className="mt-1.5 text-sm text-destructive">{err("source_type")}</p>}
              </div>

              {fieldOptions && (
                <div>
                  <Label htmlFor={id("field")} className="mb-1.5">
                    Field<span className="text-destructive" aria-hidden="true">*</span>
                  </Label>
                  <NativeSelect
                    id={id("field")}
                    name={n("field")}
                    value={row.field ?? ""}
                    onChange={(e) => update(row.key, { field: e.target.value })}
                    aria-invalid={err("field") ? true : undefined}
                    className="w-full [&>select]:h-9 [&>select]:bg-background"
                  >
                    <NativeSelectOption value="">Choose a field</NativeSelectOption>
                    {fieldOptions.map((f) => (
                      <NativeSelectOption key={f.value} value={f.value}>
                        {f.label}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                  {err("field") && <p className="mt-1.5 text-sm text-destructive">{err("field")}</p>}
                </div>
              )}

              <div className={fieldOptions ? "" : "sm:col-span-2"}>
                <Label htmlFor={id("claim")} className="mb-1.5">
                  What it supports<span className="text-destructive" aria-hidden="true">*</span>
                </Label>
                <Input
                  id={id("claim")}
                  name={n("claim")}
                  value={row.claim}
                  maxLength={200}
                  placeholder="Day 1 India net estimate"
                  onChange={(e) => update(row.key, { claim: e.target.value })}
                  aria-invalid={err("claim") ? true : undefined}
                  className="h-9 bg-background"
                />
                <p className="mt-1.5 text-right text-xs text-muted-foreground tabular-nums">{row.claim.length} / 200</p>
                {err("claim") && <p className="text-sm text-destructive">{err("claim")}</p>}
              </div>

              <div>
                <Label htmlFor={id("checked_on")} className="mb-1.5">
                  Date checked<span className="text-destructive" aria-hidden="true">*</span>
                </Label>
                <Input
                  id={id("checked_on")}
                  name={n("checked_on")}
                  inputMode="numeric"
                  placeholder="YYYY-MM-DD"
                  value={row.checked_on}
                  onChange={(e) => update(row.key, { checked_on: e.target.value })}
                  aria-invalid={err("checked_on") ? true : undefined}
                  className="h-9 bg-background"
                />
                <p className="mt-1.5 text-xs text-muted-foreground">Format YYYY-MM-DD</p>
                {err("checked_on") && <p className="text-sm text-destructive">{err("checked_on")}</p>}
              </div>
            </div>

            {picking === row.key && (
              <Picker
                label="Search the source library"
                search={searchSources}
                placeholder="Publisher or part of the URL"
                onSelect={(item) => {
                  if (item) {
                    update(row.key, {
                      url: item.meta?.url ?? "",
                      publisher: item.label,
                      source_type: item.meta?.source_type ?? row.source_type,
                      source_id: item.id,
                    });
                  }
                  setPicking(null);
                }}
              />
            )}

            <div className="flex flex-wrap gap-2">
              {picking !== row.key && (
                <Button type="button" variant="outline" className="h-8 px-3" onClick={() => setPicking(row.key)}>
                  Pick from library<span className="sr-only"> for source {i + 1}</span>
                </Button>
              )}
              <Button type="button" variant="ghost" className="h-8 px-3" disabled={i === 0} onClick={() => move(row.key, -1)}>
                Move up<span className="sr-only"> source {i + 1}</span>
              </Button>
              <Button type="button" variant="ghost" className="h-8 px-3" disabled={i === rows.length - 1} onClick={() => move(row.key, 1)}>
                Move down<span className="sr-only"> source {i + 1}</span>
              </Button>
              <Button type="button" variant="ghost" className="h-8 px-3 text-destructive hover:text-destructive" onClick={() => remove(row.key)}>
                Remove<span className="sr-only"> source {i + 1}</span>
              </Button>
            </div>
          </fieldset>
        );
      })}
      <Button type="button" variant="outline" className="h-9 px-4" onClick={add} data-testid="add-source">
        Add source
      </Button>
    </div>
  );
}
