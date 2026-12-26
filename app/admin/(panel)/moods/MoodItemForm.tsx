"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { CheckboxField, TextAreaField, TextField } from "@/components/admin/Field";
import { Picker } from "@/components/admin/editor/Picker";
import { StatusBanner } from "@/components/admin/StatusBanner";
import { SubmitButton } from "@/components/admin/SubmitButton";
import { idle } from "@/lib/form";
import { searchMovies, type PickerItem } from "../pickers";
import { saveMoodItem } from "./actions";

export type MoodItemValues = { id?: string; movie: PickerItem | null; blurb: string; is_sponsored: boolean; sponsor_name: string };

const LABELS: Record<string, string> = {
  movie_id: "Movie or series",
  blurb: "Why watch",
  is_sponsored: "Sponsored",
  sponsor_name: "Sponsor name",
};

/** PRD 8.12 item row: add a pick, or edit one. New picks are pending. */
export function MoodItemForm({ moodId, initial }: { moodId: string; initial: MoodItemValues }) {
  const [state, action] = useActionState(saveMoodItem, idle);
  const [movie, setMovie] = useState<PickerItem | null>(initial.movie);
  const v = { ...initial, ...(state.values ?? {}) } as Record<string, unknown>;
  const e = state.fieldErrors ?? {};
  const formKey = state.status === "success" ? String(state.at) : "pick";

  return (
    <form key={formKey} action={action} className="space-y-5" noValidate>
      <input type="hidden" name="mood_id" value={moodId} />
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <StatusBanner state={state} labels={LABELS} />
      <Picker label={LABELS.movie_id} name="movie_id" search={searchMovies} value={state.status === "success" ? null : movie} onSelect={setMovie} error={e.movie_id} required />
      <TextAreaField
        label={LABELS.blurb}
        name="blurb"
        rows={3}
        maxLength={280}
        required
        defaultValue={String(v.blurb ?? "")}
        error={e.blurb}
        hint="40 to 280 characters, in our own words: why this fits the mood."
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <CheckboxField label={LABELS.is_sponsored} name="is_sponsored" defaultChecked={v.is_sponsored === true || v.is_sponsored === "on"} hint='Shows a "Sponsored" label on the pick.' />
        <TextField label={LABELS.sponsor_name} name="sponsor_name" maxLength={80} defaultValue={String(v.sponsor_name ?? "")} error={e.sponsor_name} hint="Required when Sponsored is ticked." />
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t pt-5">
        <SubmitButton testId="save-pick" pendingText="Saving…">
          {initial.id ? "Save pick" : "Add pick"}
        </SubmitButton>
        {initial.id && (
          <Link href={`/admin/moods/${moodId}#picks-heading`} className="text-sm font-medium underline-offset-4 hover:underline">
            Cancel editing
          </Link>
        )}
      </div>
    </form>
  );
}
