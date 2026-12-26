"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { CheckboxField, SelectField, TextField } from "@/components/admin/Field";
import { DateField } from "@/components/admin/editor/EditorBits";
import { StatusBanner } from "@/components/admin/StatusBanner";
import { SubmitButton } from "@/components/admin/SubmitButton";
import { SourceField } from "@/components/admin/SourceField";
import { idle } from "@/lib/form";
import { BO_KINDS, BO_LANGUAGES, BO_METRICS, BO_REGIONS, BO_UNITS, dayNumber, isDate } from "@/lib/admin/release";
import type { PickerItem } from "../../../pickers";
import { saveFigure } from "./actions";

export type FigureValues = {
  id?: string;
  date: string;
  day_number: string;
  region: string;
  metric: string;
  language_version: string;
  amount: string;
  unit: string;
  kind: string;
  is_cumulative: boolean;
  note: string;
  source: PickerItem | null;
};

const LABELS: Record<string, string> = {
  date: "Date",
  day_number: "Day number",
  region: "Region",
  metric: "Metric",
  language_version: "Language version",
  amount: "Amount",
  unit: "Unit",
  kind: "Figure type",
  is_cumulative: "Figure is cumulative",
  source_id: "Source",
  new_source_url: "Source URL",
  new_source_publisher: "Publisher",
  new_source_type: "Source type",
  note: "Note",
};

/** PRD 8.8 "Add a figure" / edit one. */
export function FigureForm({ movieId, releaseDate, initial }: { movieId: string; releaseDate: string | null; initial: FigureValues }) {
  const [state, action] = useActionState(saveFigure, idle);
  const v: Record<string, string> = { ...stringValues(initial), ...state.values };
  const e = state.fieldErrors ?? {};
  const [date, setDate] = useState(v.date);
  const autoDay = isDate(date) ? dayNumber(releaseDate, date) : null;
  // After a successful add, the form starts again from empty fields.
  const formKey = state.status === "success" ? String(state.at) : "figure";

  return (
    <form key={formKey} action={action} className="space-y-5" noValidate>
      <input type="hidden" name="movie_id" value={movieId} />
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <StatusBanner state={state} labels={LABELS} />
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <div onChange={(ev) => (ev.target as HTMLInputElement).name === "date" && setDate((ev.target as HTMLInputElement).value)}>
          <DateField label={LABELS.date} name="date" required defaultValue={v.date} error={e.date} hint={releaseDate ? `Release date ${releaseDate}. The day before is allowed for paid previews.` : undefined} />
        </div>
        <TextField
          label={LABELS.day_number}
          name="day_number"
          inputMode="numeric"
          defaultValue={v.day_number}
          error={e.day_number}
          hint={autoDay !== null ? `Leave empty to use day ${autoDay}${autoDay === 0 ? " (previews)" : ""}.` : "Release day is 1; previews the day before are 0."}
        />
        <SelectField label={LABELS.region} name="region" defaultValue={v.region} error={e.region} options={[...BO_REGIONS]} />
        <SelectField label={LABELS.metric} name="metric" defaultValue={v.metric} error={e.metric} options={[...BO_METRICS]} />
        <SelectField label={LABELS.language_version} name="language_version" defaultValue={v.language_version} error={e.language_version} options={[...BO_LANGUAGES]} />
        <TextField label={LABELS.amount} name="amount" required inputMode="decimal" defaultValue={v.amount} error={e.amount} hint="At most 2 decimals, for example 12.75" />
        <SelectField label={LABELS.unit} name="unit" defaultValue={v.unit} error={e.unit} options={[...BO_UNITS]} />
        <SelectField label={LABELS.kind} name="kind" defaultValue={v.kind} error={e.kind} options={[...BO_KINDS]} />
        <div className="self-end pb-1">
          <CheckboxField label={LABELS.is_cumulative} name="is_cumulative" defaultChecked={v.is_cumulative === "on"} hint="Off: that day's own figure. On: running total to date." />
        </div>
      </div>
      <SourceField
        initial={initial.source}
        errors={e}
        values={state.values}
        required
        allowedTypes={["official", "independent_tracker", "news_outlet"]}
        hint="Makers' claim: an Official source. Estimate: an Independent tracker or News outlet."
      />
      <TextField label={LABELS.note} name="note" maxLength={200} defaultValue={v.note} error={e.note} placeholder="Revised by Sacnilk at 11:40 IST" />
      <div className="flex flex-wrap items-center gap-2 border-t pt-5">
        <SubmitButton testId="save-figure" pendingText="Saving…">
          {initial.id ? "Save figure" : "Add figure"}
        </SubmitButton>
        {initial.id && (
          <Link href={`/admin/movies/${movieId}/box-office`} className="text-sm font-medium underline-offset-4 hover:underline">
            Cancel editing
          </Link>
        )}
      </div>
    </form>
  );
}

function stringValues(f: FigureValues): Record<string, string> {
  return {
    date: f.date,
    day_number: f.day_number,
    region: f.region,
    metric: f.metric,
    language_version: f.language_version,
    amount: f.amount,
    unit: f.unit,
    kind: f.kind,
    is_cumulative: f.is_cumulative ? "on" : "",
    note: f.note,
  };
}
