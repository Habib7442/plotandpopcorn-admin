"use client";

import { useActionState } from "react";
import Link from "next/link";
import { SelectField, TextField } from "@/components/admin/Field";
import { DateField } from "@/components/admin/editor/EditorBits";
import { StatusBanner } from "@/components/admin/StatusBanner";
import { SubmitButton } from "@/components/admin/SubmitButton";
import { idle } from "@/lib/form";
import { RATING_SCALES, SENTIMENTS } from "@/lib/admin/release";
import { saveReview } from "./actions";

export type ReviewValues = {
  id?: string;
  outlet: string;
  critic_name: string;
  url: string;
  published_on: string;
  rating_value: string;
  rating_scale: string;
  sentiment: string;
  verdict_line: string;
  quote: string;
};

const LABELS: Record<string, string> = {
  outlet: "Outlet or channel",
  critic_name: "Critic or creator name",
  url: "Review URL or YouTube link",
  published_on: "Review published on",
  rating_value: "Score",
  rating_scale: "Out of",
  sentiment: "Sentiment",
  verdict_line: "Our one-line summary",
  quote: "Short quote (optional)",
};

/** PRD 8.9 "Add a review line" / edit one. */
export function ReviewForm({ movieId, initial }: { movieId: string; initial: ReviewValues }) {
  const [state, action] = useActionState(saveReview, idle);
  const v: Record<string, string> = { ...initial, ...state.values };
  const e = state.fieldErrors ?? {};
  const formKey = state.status === "success" ? String(state.at) : "review";

  return (
    <form key={formKey} action={action} className="space-y-5" noValidate>
      <input type="hidden" name="movie_id" value={movieId} />
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <StatusBanner state={state} labels={LABELS} />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField label={LABELS.outlet} name="outlet" required maxLength={80} defaultValue={v.outlet} error={e.outlet} placeholder="The Hindu, or a YouTube channel" />
        <TextField label={LABELS.critic_name} name="critic_name" maxLength={80} defaultValue={v.critic_name} error={e.critic_name} />
        <TextField label={LABELS.url} name="url" type="url" required defaultValue={v.url} error={e.url} placeholder="https://" hint="A YouTube link makes this a video review: the site embeds the video." />
        <DateField label={LABELS.published_on} name="published_on" defaultValue={v.published_on} error={e.published_on} hint="Optional. Format YYYY-MM-DD" />
        <TextField label={LABELS.rating_value} name="rating_value" inputMode="decimal" defaultValue={v.rating_value} error={e.rating_value} hint="Optional. Leave empty when the outlet gives no score." />
        <SelectField label={LABELS.rating_scale} name="rating_scale" defaultValue={v.rating_scale} error={e.rating_scale} options={[...RATING_SCALES]} />
        <SelectField label={LABELS.sentiment} name="sentiment" defaultValue={v.sentiment} error={e.sentiment} options={[{ value: "", label: "Not stated (video reviews only)" }, ...SENTIMENTS]} />
      </div>
      <TextField label={LABELS.verdict_line} name="verdict_line" required maxLength={200} defaultValue={v.verdict_line} error={e.verdict_line} hint="20 to 200 characters, in our own words." />
      <TextField label={LABELS.quote} name="quote" maxLength={300} defaultValue={v.quote} error={e.quote} hint="At most 25 words, copied exactly. Shown in quote marks with the outlet named." />
      <div className="flex flex-wrap items-center gap-2 border-t pt-5">
        <SubmitButton testId="save-review" pendingText="Saving…">
          {initial.id ? "Save review line" : "Add review line"}
        </SubmitButton>
        {initial.id && (
          <Link href={`/admin/movies/${movieId}/reviews`} className="text-sm font-medium underline-offset-4 hover:underline">
            Cancel editing
          </Link>
        )}
      </div>
    </form>
  );
}
