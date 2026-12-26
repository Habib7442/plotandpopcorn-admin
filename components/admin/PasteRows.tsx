"use client";

import { useActionState, useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { pasteIdle, type PasteState } from "@/lib/admin/paste";
import { SOURCE_TYPES } from "@/lib/sources";
import * as t from "@/lib/admin/table";

/**
 * Paste rows (rule A16): paste CSV with a header line, press **Check rows** to
 * see a parsed preview with an error per row, then **Add these rows**. Only
 * valid rows are added; new source URLs need a type first.
 */
export function PasteRows({
  action,
  header,
  hidden,
  allowedSourceTypes,
  example,
}: {
  action: (prev: PasteState, formData: FormData) => Promise<PasteState>;
  header: readonly string[];
  hidden: Record<string, string>;
  /** Source types offered for new URLs (defaults to all). */
  allowedSourceTypes?: readonly string[];
  example?: string;
}) {
  const id = useId();
  const [state, formAction, pending] = useActionState(action, pasteIdle);
  const [text, setText] = useState("");
  const [checked, setChecked] = useState<string | null>(null);

  // After a check, the box shows the checked text; after adding, it clears.
  useEffect(() => {
    if (state.status === "idle") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setText(state.text ?? "");
    setChecked(state.text ?? null);
  }, [state]);

  const typeOptions = SOURCE_TYPES.filter((s) => !allowedSourceTypes || allowedSourceTypes.includes(s.value));
  const stale = checked === null || checked !== text;
  const valid = (state.rows ?? []).filter((r) => !r.error && !r.added).length;

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <div>
        <Label htmlFor={`${id}-csv`} className="mb-1.5">
          Rows (CSV with a header line)
        </Label>
        <Textarea
          id={`${id}-csv`}
          name="csv"
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck={false}
          aria-describedby={`${id}-hint`}
          className="field-sizing-fixed bg-background font-mono text-xs"
          placeholder={example ?? header.join(",")}
        />
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-muted-foreground">
          First line: <span className="font-mono break-all">{header.join(",")}</span>. Up to 200 rows. Pasting from a spreadsheet works too.
        </p>
      </div>

      {state.status !== "idle" && state.message && (
        <p role={state.status === "error" ? "alert" : "status"} className={`text-sm ${state.status === "error" ? "text-destructive" : "text-success"}`}>
          {state.message}
        </p>
      )}

      {state.rows && state.rows.length > 0 && state.columns && (
        <div className={t.tableWrap}>
          <table className={t.table}>
            <caption className="sr-only">Parsed rows</caption>
            <thead className={t.thead}>
              <tr>
                <th scope="col" className={t.th}>Line</th>
                {state.columns.map((c) => (
                  <th key={c} scope="col" className={t.th}>{c}</th>
                ))}
                <th scope="col" className={t.th}>Result</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {state.rows.map((r) => (
                <tr key={r.line} className={t.tr}>
                  <td className={`${t.tdTitle} tabular-nums`}>Line {r.line}</td>
                  {state.columns!.map((c, i) => (
                    <td key={c} data-label={c} className={`${t.td} max-w-48 break-words text-xs`}>{r.cells[i] || <span className="text-muted-foreground">—</span>}</td>
                  ))}
                  <td data-label="Result" className={t.td}>
                    {r.added ? <span className="text-success">Added</span> : r.error ? <span className="text-destructive">{r.error}</span> : <span className="text-success">OK</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!stale && state.newSources && state.newSources.length > 0 && (
        <fieldset className="space-y-3 rounded-xl border p-4">
          <legend className="px-1 text-sm font-medium">New sources: choose a type for each</legend>
          {state.newSources.map((s, i) => (
            <div key={s.url} className="grid gap-2 sm:grid-cols-[1fr_16rem] sm:items-center">
              <input type="hidden" name={`new_source_url_${i}`} value={s.url} />
              <label htmlFor={`${id}-type-${i}`} className="text-sm break-all">
                <span className="font-medium">{s.publisher || "Unnamed"}</span> <span className="text-muted-foreground">{s.url}</span>
              </label>
              <NativeSelect id={`${id}-type-${i}`} name={`new_source_type_${i}`} defaultValue="" className="w-full [&>select]:h-9 [&>select]:bg-background">
                <NativeSelectOption value="">Choose a type</NativeSelectOption>
                {typeOptions.map((o) => (
                  <NativeSelectOption key={o.value} value={o.value}>{o.label}</NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
          ))}
        </fieldset>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="intent" value="check" variant="outline" className="h-9 px-4" disabled={pending}>
          {pending ? "Working…" : "Check rows"}
        </Button>
        <Button type="submit" name="intent" value="add" className="h-9 px-4" disabled={pending || stale || !state.canAdd}>
          {valid > 0 ? `Add these rows (${valid})` : "Add these rows"}
        </Button>
        {stale && checked !== null && <span className="self-center text-xs text-muted-foreground">The text changed. Check the rows again.</span>}
      </div>
    </form>
  );
}
