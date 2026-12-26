"use client";

import { useActionState, useState } from "react";
import { CheckboxField, SelectField, TextField } from "@/components/admin/Field";
import { CheckboxGroup } from "@/components/admin/editor/EditorBits";
import { Picker } from "@/components/admin/editor/Picker";
import { StatusBanner } from "@/components/admin/StatusBanner";
import { SubmitButton } from "@/components/admin/SubmitButton";
import { SourceField } from "@/components/admin/SourceField";
import { idle, type FormState } from "@/lib/form";
import { OTT_LANGUAGES, OTT_PRECISIONS, OTT_TYPES } from "@/lib/admin/release";
import { searchMovies, type PickerItem } from "../pickers";
import { saveOtt } from "./actions";

export type OttValues = {
  id?: string;
  movie: PickerItem | null;
  platform_id: string;
  release_date: string;
  date_precision: string;
  release_type: string;
  season_number: string;
  languages: string[];
  confirmed: boolean;
  source: PickerItem | null;
  note: string;
  is_live: boolean;
};

const LABELS: Record<string, string> = {
  movie_id: "Movie or series",
  platform_id: "Platform",
  release_date: "Release date",
  date_precision: "Date precision",
  release_type: "Release type",
  season_number: "Season number",
  languages: "Languages",
  confirmed: "Confirmed by platform",
  source_id: "Source",
  new_source_url: "Source URL",
  new_source_publisher: "Publisher",
  new_source_type: "Source type",
  note: "Note",
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** PRD 8.10 "Add an OTT release" / edit one. */
export function OttForm({ initial, platforms, initialState }: { initial: OttValues; platforms: { id: string; name: string }[]; initialState?: FormState }) {
  const [state, action] = useActionState(saveOtt, initialState ?? idle);
  const sv = state.values;
  const e = state.fieldErrors ?? {};
  const [movie, setMovie] = useState<PickerItem | null>(initial.movie);
  const [precision, setPrecision] = useState(sv?.date_precision ?? initial.date_precision);
  const [type, setType] = useState(sv?.release_type ?? initial.release_type);
  const languages = sv ? (sv.languages ? sv.languages.split(",") : []) : initial.languages;

  return (
    <form action={action} className="space-y-6" noValidate>
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <StatusBanner state={state} labels={LABELS} />
      <div className="space-y-2">
        <Picker label={LABELS.movie_id} name="movie_id" search={searchMovies} value={movie} onSelect={setMovie} error={e.movie_id} required />
        {!movie && (
          <p className="text-xs text-muted-foreground">
            Not in the list?{" "}
            <a href="/admin/movies/new" target="_blank" rel="noopener noreferrer" className="font-medium text-foreground underline underline-offset-4">
              Create new movie or series (opens in a new tab)
            </a>
            , save it, then search again here.
          </p>
        )}
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <SelectField
          label={LABELS.platform_id}
          name="platform_id"
          required
          defaultValue={sv?.platform_id ?? initial.platform_id}
          error={e.platform_id}
          options={[{ value: "", label: "Choose a platform" }, ...platforms.map((p) => ({ value: p.id, label: p.name }))]}
        />
        <SelectField label={LABELS.date_precision} name="date_precision" defaultValue={precision} error={e.date_precision} options={[...OTT_PRECISIONS]} onValueChange={setPrecision} />
        {precision !== "tba" && (
          <TextField
            label={LABELS.release_date}
            name="release_date"
            required
            inputMode="numeric"
            placeholder={precision === "month" ? "YYYY-MM" : "YYYY-MM-DD"}
            defaultValue={sv?.release_date ?? (precision === "month" ? initial.release_date.slice(0, 7) : initial.release_date)}
            error={e.release_date}
            hint={precision === "month" ? "The month only, YYYY-MM." : "Format YYYY-MM-DD. Weeks run Friday to Thursday (IST)."}
          />
        )}
        <SelectField label={LABELS.release_type} name="release_type" defaultValue={type} error={e.release_type} options={[...OTT_TYPES]} onValueChange={setType} />
        {type === "new_season" && (
          <TextField label={LABELS.season_number} name="season_number" required inputMode="numeric" defaultValue={sv?.season_number ?? initial.season_number} error={e.season_number} />
        )}
      </div>
      <CheckboxGroup legend={`${LABELS.languages} (at least one)`} name="languages" options={OTT_LANGUAGES.map((l) => ({ value: l, label: cap(l) }))} defaultValues={languages} error={e.languages} />
      <div className="space-y-4 rounded-xl border p-4">
        <CheckboxField
          label={LABELS.confirmed}
          name="confirmed"
          defaultChecked={sv ? sv.confirmed === "on" : initial.confirmed}
          hint="Needs a Platform announcement or Official source. Unconfirmed releases show as “Expected, not confirmed by the platform”."
        />
        <SourceField initial={initial.source} errors={e} values={sv} hint="Required when confirmed." />
      </div>
      <TextField label={LABELS.note} name="note" maxLength={200} defaultValue={sv?.note ?? initial.note} error={e.note} />
      <CheckboxField label="Live on the public site" name="is_live" defaultChecked={sv ? sv.is_live === "on" : initial.is_live} hint="Off keeps it pending." />
      <div className="flex flex-wrap gap-2 border-t pt-5">
        <SubmitButton testId="save-ott" pendingText="Saving…">
          {initial.id ? "Save OTT release" : "Add OTT release"}
        </SubmitButton>
      </div>
    </form>
  );
}
