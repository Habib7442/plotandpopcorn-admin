"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { idle, type FormState } from "@/lib/form";
import { CheckboxField, SelectField, TextAreaField, TextField } from "@/components/admin/Field";
import { CheckboxGroup, DateField, Section } from "@/components/admin/editor/EditorBits";
import { useEditorForm } from "@/components/admin/editor/useEditorForm";
import { ChecklistDialog } from "@/components/admin/editor/ChecklistDialog";
import { EditorActions, EditorBanner } from "@/components/admin/editor/EditorActions";
import { MediaPicker } from "@/components/admin/editor/MediaPicker";
import { SourceRows, type SourceRowValue } from "@/components/admin/editor/SourceRows";
import { SEO_LABELS, SeoFields, type SeoValues } from "@/components/admin/editor/SeoFields";
import { OfficialLinkFields } from "@/components/admin/editor/OfficialLinkFields";
import { labelsWithRows } from "@/lib/admin/picker-items";
import { linkLabels, MOVIE_LINKS } from "@/lib/admin/links";
import { CERTIFICATES, GENRES, INDUSTRIES, KINDS, LANGUAGES, MOVIE_SOURCE_FIELDS, PAGE_STATUSES, PRECISIONS, RELEASE_STATUSES } from "@/lib/movies";
import { similarMovies, type PickerItem } from "../pickers";
import { saveMovie } from "./actions";
import { CreditRows, type CreditValue } from "./CreditRows";
import { AvailabilityRows, type AvailabilityValue } from "./AvailabilityRows";

export type MovieValues = {
  id?: string;
  status: string;
  title: string;
  original_title: string;
  slug: string;
  kind: string;
  year: string;
  industry: string;
  original_language: string;
  languages: string[];
  genres: string[];
  synopsis_md: string;
  release_date_india: string;
  release_date_precision: string;
  release_status: string;
  runtime_minutes: string;
  certificate: string;
  season_count: string;
  production_houses: string;
  poster: PickerItem | null;
  backdrop: PickerItem | null;
  trailer_url: string;
  verdict_md: string;
  links: Record<string, string>;
  tracker_status: string;
  tracker_intro_md: string;
  roundup_status: string;
  roundup_intro_md: string;
  tracker_seo_title: string;
  tracker_meta_description: string;
  roundup_seo_title: string;
  roundup_meta_description: string;
  imdb_id: string;
  tmdb_id: string;
  seo: SeoValues;
  credits: CreditValue[];
  availability: AvailabilityValue[];
  sources: SourceRowValue[];
};

const LABELS: Record<string, string> = {
  title: "Title",
  original_title: "Original title",
  slug: "Slug",
  kind: "Kind",
  year: "Year",
  industry: "Industry",
  original_language: "Original language",
  languages: "Dubbed / available languages",
  genres: "Genres",
  synopsis_md: "Synopsis",
  release_date_india: "India theatrical release date",
  release_date_precision: "Date precision",
  release_status: "Release status",
  runtime_minutes: "Runtime (minutes)",
  certificate: "Certificate (CBFC)",
  season_count: "Seasons (series only)",
  production_houses: "Production houses",
  poster_media_id: "Poster",
  backdrop_media_id: "Backdrop / cover",
  trailer_url: "Official trailer URL",
  verdict_md: "Should you watch?",
  tracker_status: "Box office page status",
  tracker_intro_md: "Box office intro",
  roundup_status: "Reviews roundup page status",
  roundup_intro_md: "Roundup intro",
  tracker_seo_title: "Box office page SEO title",
  tracker_meta_description: "Box office page meta description",
  roundup_seo_title: "Roundup page SEO title",
  roundup_meta_description: "Roundup page meta description",
  imdb_id: "IMDb id",
  tmdb_id: "TMDB id",
  ...linkLabels(MOVIE_LINKS),
  ...SEO_LABELS,
};

export function MovieForm({
  initial,
  platforms,
  today,
  isAdmin,
  initialState,
  linkedPosts,
}: {
  initial: MovieValues;
  platforms: { id: string; name: string }[];
  today: string;
  isAdmin: boolean;
  initialState?: FormState;
  linkedPosts?: React.ReactNode;
}) {
  const { state, onSubmit, onKeyDown, pending } = useEditorForm(saveMovie, initialState ?? idle);
  const e = state.fieldErrors ?? {};
  const live = initial.status === "published";
  const [kind, setKind] = useState(initial.kind);
  const [title, setTitle] = useState("");
  // A new movie saved with a child-row error keeps its id for every later save.
  const [savedId, setSavedId] = useState<string | undefined>(undefined);
  if (state.savedId && state.savedId !== savedId) setSavedId(state.savedId);
  const movieId = initial.id ?? savedId;

  return (
    <form onSubmit={onSubmit} onKeyDown={onKeyDown} className="space-y-6" noValidate>
      {movieId && <input type="hidden" name="id" value={movieId} />}
      {!initial.id && savedId && <input type="hidden" name="was_new" value="1" />}
      <EditorBanner state={state} labels={labelsWithRows(LABELS)} />

      <Section id="basics" title="1. Basics">
        <div
          className="grid gap-5 sm:grid-cols-2"
          onChange={(ev) => {
            const t = ev.target as HTMLInputElement;
            if (t.name === "title") setTitle(t.value);
          }}
        >
          <div className="sm:col-span-2">
            <TextField label={LABELS.title} name="title" required maxLength={150} defaultValue={initial.title} error={e.title} />
            {!initial.id && <DuplicateCheck title={title} />}
          </div>
          <TextField label={LABELS.original_title} name="original_title" maxLength={150} defaultValue={initial.original_title} error={e.original_title} hint="Optional, for example the Telugu-script title." />
          <TextField
            label={LABELS.slug}
            name="slug"
            defaultValue={initial.slug}
            error={e.slug}
            hint={live ? "This page is live. Changing the slug creates a 301 redirect from the old URL." : "Leave empty to use title-year, for example king-2026."}
          />
          <SelectField label={LABELS.kind} name="kind" required defaultValue={initial.kind} error={e.kind} options={KINDS} onValueChange={setKind} />
          <TextField label={LABELS.year} name="year" required inputMode="numeric" defaultValue={initial.year} error={e.year} />
          <SelectField label={LABELS.industry} name="industry" required defaultValue={initial.industry} error={e.industry} options={[{ value: "", label: "Choose an industry" }, ...INDUSTRIES]} />
          <SelectField
            label={LABELS.original_language}
            name="original_language"
            required
            defaultValue={initial.original_language}
            error={e.original_language}
            options={[{ value: "", label: "Choose a language" }, ...LANGUAGES]}
          />
          <div className="sm:col-span-2">
            <CheckboxGroup legend={LABELS.languages} name="languages" options={LANGUAGES} defaultValues={initial.languages} error={e.languages} />
          </div>
          <div className="sm:col-span-2">
            <CheckboxGroup legend={LABELS.genres} name="genres" options={GENRES} defaultValues={initial.genres} error={e.genres} />
          </div>
          <div className="sm:col-span-2">
            <TextAreaField
              label={LABELS.synopsis_md}
              name="synopsis_md"
              rows={4}
              maxLength={800}
              defaultValue={initial.synopsis_md}
              error={e.synopsis_md}
              hint="Required to publish: 40 to 800 characters, in your own words."
            />
          </div>
        </div>
      </Section>

      <Section id="release" title="2. Release">
        <div className="grid gap-5 sm:grid-cols-2">
          <DateField label={LABELS.release_date_india} name="release_date_india" defaultValue={initial.release_date_india} error={e.release_date_india} hint="YYYY-MM-DD. Needed when the precision is Exact day." />
          <SelectField label={LABELS.release_date_precision} name="release_date_precision" defaultValue={initial.release_date_precision} error={e.release_date_precision} options={PRECISIONS} />
          <SelectField label={LABELS.release_status} name="release_status" defaultValue={initial.release_status} error={e.release_status} options={RELEASE_STATUSES} />
          <TextField label={LABELS.runtime_minutes} name="runtime_minutes" inputMode="numeric" defaultValue={initial.runtime_minutes} error={e.runtime_minutes} />
          <SelectField label={LABELS.certificate} name="certificate" defaultValue={initial.certificate} error={e.certificate} options={[{ value: "", label: "Not set" }, ...CERTIFICATES]} />
          {kind === "series" && <TextField label={LABELS.season_count} name="season_count" inputMode="numeric" defaultValue={initial.season_count} error={e.season_count} />}
          <div className="sm:col-span-2">
            <TextField label={LABELS.production_houses} name="production_houses" defaultValue={initial.production_houses} error={e.production_houses} hint="Separate with commas, for example Red Chillies Entertainment, Marflix Pictures." />
          </div>
        </div>
      </Section>

      <Section id="media" title="3. Media">
        <div className="space-y-6">
          <MediaPicker label={LABELS.poster_media_id} name="poster_media_id" initial={initial.poster} error={e.poster_media_id} hint="2:3 ratio recommended (Google's movie carousel wants images near 6:9)." />
          <MediaPicker label={LABELS.backdrop_media_id} name="backdrop_media_id" initial={initial.backdrop} error={e.backdrop_media_id} hint="16:9." />
          <TextField label={LABELS.trailer_url} name="trailer_url" type="url" inputMode="url" defaultValue={initial.trailer_url} error={e.trailer_url} hint="YouTube only. The video id is read from the link when you save." />
        </div>
      </Section>

      <Section id="credits" title="4. Cast and crew">
        <CreditRows initial={initial.credits} errors={e} />
      </Section>

      <Section id="availability" title="5. Where to watch">
        <AvailabilityRows initial={initial.availability} errors={e} platforms={platforms} today={today} canDeleteSaved={isAdmin} />
      </Section>

      <Section id="verdict" title="6. Verdict and moods">
        <TextAreaField label={LABELS.verdict_md} name="verdict_md" rows={3} maxLength={400} defaultValue={initial.verdict_md} error={e.verdict_md} hint="Optional." />
        <p className="text-sm text-muted-foreground">Mood tags are managed in Mood picks (coming in a later phase).</p>
      </Section>

      <Section id="links" title="7. Official links" description="https only. Official accounts only.">
        <OfficialLinkFields keys={MOVIE_LINKS} values={initial.links} errors={e} />
      </Section>

      <Section id="sources" title="8. Sources for movie facts" description="Not needed to save. Needed to publish when the release date is an exact day (add a source with Field = Release date).">
        <SourceRows prefix="movie_sources" initial={initial.sources} errors={e} today={today} fieldOptions={MOVIE_SOURCE_FIELDS} />
      </Section>

      <Section
        id="pages"
        title="9. Box office and roundup pages"
        description={
          initial.id ? (
            <>
              Figures and review lines are added on their own pages:{" "}
              <Link href={`/admin/movies/${initial.id}/box-office`} className="font-medium text-foreground underline underline-offset-4">Open box office tracker</Link>
              {" · "}
              <Link href={`/admin/movies/${initial.id}/reviews`} className="font-medium text-foreground underline underline-offset-4">Open reviews roundup</Link>
            </>
          ) : (
            "Save the movie first, then add box office figures and review lines."
          )
        }
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <SelectField label={LABELS.tracker_status} name="tracker_status" defaultValue={initial.tracker_status} error={e.tracker_status} options={PAGE_STATUSES} />
          <SelectField label={LABELS.roundup_status} name="roundup_status" defaultValue={initial.roundup_status} error={e.roundup_status} options={PAGE_STATUSES} />
          <TextAreaField label={LABELS.tracker_intro_md} name="tracker_intro_md" rows={3} maxLength={1000} defaultValue={initial.tracker_intro_md} error={e.tracker_intro_md} hint="Own words, shown above the table." />
          <TextAreaField label={LABELS.roundup_intro_md} name="roundup_intro_md" rows={3} maxLength={1000} defaultValue={initial.roundup_intro_md} error={e.roundup_intro_md} />
          <TextField
            label={LABELS.tracker_seo_title}
            name="tracker_seo_title"
            maxLength={60}
            defaultValue={initial.tracker_seo_title}
            error={e.tracker_seo_title}
            hint="Optional. Empty uses the automatic title, e.g. “{Title} box office collection day 5”, which updates with each new day."
          />
          <TextField
            label={LABELS.roundup_seo_title}
            name="roundup_seo_title"
            maxLength={60}
            defaultValue={initial.roundup_seo_title}
            error={e.roundup_seo_title}
            hint="Optional. Empty uses “{Title} review roundup: what critics say”."
          />
          <TextAreaField
            label={LABELS.tracker_meta_description}
            name="tracker_meta_description"
            rows={2}
            maxLength={160}
            defaultValue={initial.tracker_meta_description}
            error={e.tracker_meta_description}
            hint="Optional. Empty uses an automatic line with the latest total."
          />
          <TextAreaField
            label={LABELS.roundup_meta_description}
            name="roundup_meta_description"
            rows={2}
            maxLength={160}
            defaultValue={initial.roundup_meta_description}
            error={e.roundup_meta_description}
            hint="Optional. Empty uses an automatic line with the review count."
          />
        </div>
      </Section>

      <Section id="seo" title="10. SEO">
        <SeoFields values={initial.seo} errors={e} schemaOptions={["Movie", "TVSeries"]} />
      </Section>

      {linkedPosts}

      <Section id="external" title="12. External IDs" description="Optional. Stored only; nothing is imported.">
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField label={LABELS.imdb_id} name="imdb_id" defaultValue={initial.imdb_id} error={e.imdb_id} placeholder="tt1234567" />
          <TextField label={LABELS.tmdb_id} name="tmdb_id" inputMode="numeric" defaultValue={initial.tmdb_id} error={e.tmdb_id} />
        </div>
      </Section>

      {live && (
        <div className="rounded-lg border bg-muted/30 px-4 py-3">
          <CheckboxField
            // Remounts unticked after each successful save, so the next save doesn't bump the date again.
            key={state.status === "success" ? String(state.at) : "material"}
            label="Material update"
            name="material_update"
            hint='Tick when this update changes facts readers rely on (release date, cast, where to watch). The public "Updated" date then changes. Leave it off for typo fixes.'
          />
        </div>
      )}

      <EditorActions status={initial.status} isNew={!initial.id} pending={pending} />
      <ChecklistDialog state={state} pending={pending} />
    </form>
  );
}

/** PRD 8.5: while typing a new title, show possible duplicates (trigram match). */
function DuplicateCheck({ title }: { title: string }) {
  const [items, setItems] = useState<PickerItem[]>([]);
  const [, start] = useTransition();

  useEffect(() => {
    const q = title.trim();
    if (q.length < 3) return;
    const t = setTimeout(() => start(async () => setItems(await similarMovies(q))), 400);
    return () => clearTimeout(t);
  }, [title]);

  if (title.trim().length < 3 || items.length === 0) return null;
  return (
    <div role="status" className="mt-2 rounded-lg border border-warning/30 bg-warning-soft px-3.5 py-3 text-sm text-warning">
      <p className="font-medium">Possible duplicates</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        {items.map((m) => (
          <li key={m.id}>
            <Link href={`/admin/movies/${m.id}`} target="_blank" className="underline underline-offset-4">
              {m.label}
            </Link>{" "}
            <span className="font-mono text-xs">{m.slug}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1">Open one to check before creating a new movie.</p>
    </div>
  );
}
