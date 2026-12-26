"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { TextField } from "@/components/admin/Field";
import { Picker } from "@/components/admin/editor/Picker";
import { SourceField } from "@/components/admin/SourceField";
import { StatusBanner } from "@/components/admin/StatusBanner";
import { SubmitButton } from "@/components/admin/SubmitButton";
import { idle } from "@/lib/form";
import { searchSongs, type PickerItem } from "../pickers";
import { saveChartEntry } from "./actions";

export type ChartRowValues = { id?: string; position: string; previous_position: string; song: PickerItem | null; source: PickerItem | null };

const LABELS: Record<string, string> = { position: "Position", previous_position: "Previous position", song_id: "Song", source_id: "Source", new_source_url: "New source URL", new_source_publisher: "New source publisher", new_source_type: "New source type" };

/** One chart position: add or edit. New rows are pending. */
export function ChartRowForm({ chart, weekStart, initial }: { chart: string; weekStart: string; initial: ChartRowValues }) {
  const [state, action] = useActionState(saveChartEntry, idle);
  const [song, setSong] = useState<PickerItem | null>(initial.song);
  const v = { ...(initial as unknown as Record<string, string>), ...(state.values ?? {}) };
  const e = state.fieldErrors ?? {};
  const formKey = state.status === "success" && !initial.id ? String(state.at) : "row";

  return (
    <form key={formKey} action={action} className="space-y-5" noValidate>
      <input type="hidden" name="chart" value={chart} />
      <input type="hidden" name="week_start" value={weekStart} />
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <StatusBanner state={state} labels={LABELS} />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField label={LABELS.position} name="position" inputMode="numeric" required defaultValue={v.position} error={e.position} hint="1 to 100." />
        <TextField label={LABELS.previous_position} name="previous_position" inputMode="numeric" defaultValue={v.previous_position} error={e.previous_position} hint="Empty for a new entry." />
      </div>
      <Picker
        label={LABELS.song_id}
        name="song_id"
        search={searchSongs}
        value={state.status === "success" && !initial.id ? null : song}
        onSelect={setSong}
        error={e.song_id}
        required
        hint="Not listed? Add it first."
        emptyText="No song found. Add it with New song."
      />
      <p className="-mt-3 text-sm">
        <Link href="/admin/songs/new" target="_blank" className="font-medium underline underline-offset-4">New song</Link>{" "}
        <span className="text-muted-foreground">(opens in a new tab; then search for it here)</span>
      </p>
      <SourceField initial={initial.source} errors={e} values={state.values} allowedTypes={["chart"]} required hint="The chart's own page for this week (type Chart)." />
      <div className="flex flex-wrap items-center gap-2 border-t pt-5">
        <SubmitButton testId="save-chart-row" pendingText="Saving…">{initial.id ? "Save row" : "Add row"}</SubmitButton>
        {initial.id && (
          <Link href={`/admin/charts/${chart}/${weekStart}#row-form-heading`} className="text-sm font-medium underline-offset-4 hover:underline">Cancel editing</Link>
        )}
      </div>
    </form>
  );
}
