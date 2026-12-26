"use client";

import { useActionState, useState } from "react";
import { SelectField, TextAreaField, TextField } from "@/components/admin/Field";
import { Picker } from "@/components/admin/editor/Picker";
import { StatusBanner } from "@/components/admin/StatusBanner";
import { SubmitButton } from "@/components/admin/SubmitButton";
import { idle } from "@/lib/form";
import { LANGUAGES } from "@/lib/movies";
import { searchMovies, type PickerItem } from "../pickers";
import { saveSong } from "./actions";

export type SongValues = {
  id?: string;
  title: string;
  slug: string;
  movie: PickerItem | null;
  album_title: string;
  singers: string;
  composer: string;
  lyricist: string;
  language: string;
  youtube_url: string;
  spotify_url: string;
  about_md: string;
};

const LABELS: Record<string, string> = {
  title: "Song title",
  slug: "Slug",
  movie_id: "Movie or series",
  album_title: "Album title",
  singers: "Singers",
  composer: "Music director",
  lyricist: "Lyricist",
  language: "Language",
  youtube_url: "Official YouTube video URL",
  spotify_url: "Spotify track URL",
  about_md: "About the song",
};

/** PRD 8.13 song editor. There is deliberately no lyrics field. */
export function SongForm({ initial }: { initial: SongValues }) {
  const [state, action] = useActionState(saveSong, idle);
  const [movie, setMovie] = useState<PickerItem | null>(initial.movie);
  const v: Record<string, string> = { ...(initial as unknown as Record<string, string>), ...(state.values ?? {}) };
  const e = state.fieldErrors ?? {};

  return (
    <form action={action} className="space-y-6" noValidate>
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <StatusBanner state={state} labels={LABELS} />
      <p className="rounded-lg border border-warning/40 bg-warning-soft px-4 py-3 text-sm font-medium text-warning">Never paste lyrics. Credit the lyricist by name only.</p>
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField label={LABELS.title} name="title" required maxLength={150} defaultValue={v.title} error={e.title} />
        <TextField label={LABELS.slug} name="slug" defaultValue={v.slug} error={e.slug} hint="Leave empty to make one from the title." />
        <div className="sm:col-span-2">
          <Picker label={LABELS.movie_id} name="movie_id" search={searchMovies} value={movie} onSelect={setMovie} error={e.movie_id} hint="Optional. The song shows on the movie page once that page is published." />
        </div>
        <TextField label={LABELS.album_title} name="album_title" maxLength={150} defaultValue={v.album_title} error={e.album_title} hint="Optional. Shown when there's no published movie page, for example a non-film single." />
        <SelectField label={LABELS.language} name="language" required defaultValue={v.language} error={e.language} options={[{ value: "", label: "Choose…" }, ...LANGUAGES]} />
        <div className="sm:col-span-2">
          <TextField label={LABELS.singers} name="singers" defaultValue={v.singers} error={e.singers} hint="Separate names with commas." />
        </div>
        <TextField label={LABELS.composer} name="composer" maxLength={120} defaultValue={v.composer} error={e.composer} />
        <TextField label={LABELS.lyricist} name="lyricist" maxLength={120} defaultValue={v.lyricist} error={e.lyricist} hint="Credit name only." />
        <TextField label={LABELS.youtube_url} name="youtube_url" type="url" defaultValue={v.youtube_url} error={e.youtube_url} hint="Optional. The label's or artist's official upload." />
        <TextField label={LABELS.spotify_url} name="spotify_url" type="url" defaultValue={v.spotify_url} error={e.spotify_url} hint="Optional. https://open.spotify.com/track/…" />
        <div className="sm:col-span-2">
          <TextAreaField label={LABELS.about_md} name="about_md" rows={4} maxLength={500} defaultValue={v.about_md} error={e.about_md} hint="Optional, own words, at most 500 characters." />
        </div>
      </div>
      <div className="border-t pt-5">
        <SubmitButton testId="save-song" pendingText="Saving…">
          {initial.id ? "Save song" : "Add song"}
        </SubmitButton>
      </div>
    </form>
  );
}
