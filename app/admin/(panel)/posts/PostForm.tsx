"use client";

import { useEffect, useRef, useState } from "react";
import { idle, type FormState } from "@/lib/form";
import { CheckboxField, SelectField, TextAreaField, TextField } from "@/components/admin/Field";
import { DateField, IntentButton, Section, StatusBadge } from "@/components/admin/editor/EditorBits";
import { useEditorForm } from "@/components/admin/editor/useEditorForm";
import { ChecklistDialog } from "@/components/admin/editor/ChecklistDialog";
import { EditorActions, EditorBanner } from "@/components/admin/editor/EditorActions";
import { MarkdownField } from "@/components/admin/editor/MarkdownField";
import { CoverField } from "@/components/admin/editor/CoverField";
import { SourceRows, type SourceRowValue } from "@/components/admin/editor/SourceRows";
import { SEO_LABELS, SeoFields, type SeoValues } from "@/components/admin/editor/SeoFields";
import { labelsWithRows } from "@/lib/admin/picker-items";
import { formatIST } from "@/lib/format";
import { searchMovies, searchPeople, type PickerItem } from "../pickers";
import { savePost } from "./actions";
import { LinkedPicker } from "./LinkedPicker";
import { History, type Revision } from "./History";

export type PostValues = {
  id?: string;
  status: string;
  ready_for_review: boolean;
  publish_at: string | null;
  title: string;
  slug: string;
  category_id: string;
  answer_line: string;
  excerpt: string;
  language: string;
  featured: boolean;
  author_name: string;
  body_md: string;
  top_embed_url: string;
  movies: PickerItem[];
  people: PickerItem[];
  mood_ids: string[];
  verdict_md: string;
  where_to_watch_note: string;
  cover: PickerItem | null;
  sources: SourceRowValue[];
  ai_assisted: boolean;
  ai_note: string;
  ig_caption: string;
  reel_outline: string;
  seo: SeoValues;
  publish_date: string;
  publish_time: string;
};

const LABELS: Record<string, string> = {
  title: "Title",
  slug: "Slug",
  category_id: "Category",
  answer_line: "Answer line",
  excerpt: "Excerpt",
  language: "Language",
  featured: "Featured",
  author_name: "Author display name",
  body_md: "Body (Markdown)",
  top_embed_url: "Top embed URL",
  post_movies: "Linked movies",
  post_people: "Linked people",
  verdict_md: "Verdict",
  where_to_watch_note: "Where to watch note",
  cover_media_id: "Cover image",
  ai_assisted: "Written with AI help",
  ai_note: "Disclosure line",
  ig_caption: "Instagram caption idea",
  reel_outline: "Reel or carousel outline",
  publish_date: "Publish date (IST)",
  publish_time: "Publish time (IST)",
  material_update: "Material update",
  is_correction: "This is a factual correction",
  correction_note: "Correction note (public)",
  ...SEO_LABELS,
};

const AUTOSAVE_MS = 30_000;

export function PostForm({
  initial,
  categories,
  languages,
  allowlist,
  moods,
  initialState,
  revisions,
  previewCount,
  today,
}: {
  initial: PostValues;
  categories: { id: string; name: string; min_words: number; requires_movie: boolean }[];
  languages: string[];
  allowlist: string[];
  moods: { id: string; name: string; status: string }[];
  initialState?: FormState;
  revisions: Revision[];
  previewCount: number;
  today: string;
}) {
  const { state, onSubmit, onKeyDown, submitIntent, pending } = useEditorForm(savePost, initialState ?? idle);
  const e = state.fieldErrors ?? {};
  const live = initial.status === "published";
  const [categoryId, setCategoryId] = useState(initial.category_id);
  const category = categories.find((c) => c.id === categoryId);
  const [isCorrection, setIsCorrection] = useState(false);
  const [material, setMaterial] = useState(false);
  const materialTouched = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const dirty = useRef(false);

  // Autosave (rule A17): drafts only, every 30 s when something changed.
  const canAutosave = Boolean(initial.id) && initial.status === "draft";
  useEffect(() => {
    if (!canAutosave) return;
    const t = setInterval(() => {
      if (dirty.current && !pending && formRef.current) {
        dirty.current = false;
        submitIntent(formRef.current, "autosave");
      }
    }, AUTOSAVE_MS);
    return () => clearInterval(t);
  }, [canAutosave, pending, submitIntent]);


  function bodyEdited() {
    if (live && !materialTouched.current) setMaterial(true);
  }

  return (
    <form
      ref={formRef}
      onSubmit={(ev) => {
        dirty.current = false;
        onSubmit(ev);
      }}
      onKeyDown={onKeyDown}
      onInput={() => {
        dirty.current = true;
      }}
      className="space-y-6"
      noValidate
    >
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <EditorBanner state={state} labels={labelsWithRows(LABELS)} />

      <Section id="basics" title="1. Basics">
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <TextField label={LABELS.title} name="title" required maxLength={70} defaultValue={initial.title} error={e.title} hint="10 to 70 characters; aim for about 60." />
          </div>
          <TextField
            label={LABELS.slug}
            name="slug"
            defaultValue={initial.slug}
            error={e.slug}
            hint={live ? "This post is live. Changing the slug creates a 301 redirect from the old URL." : "Leave empty to make one from the title."}
          />
          <SelectField
            label={LABELS.category_id}
            name="category_id"
            required
            defaultValue={initial.category_id}
            error={e.category_id}
            onValueChange={setCategoryId}
            options={[{ value: "", label: "Choose a category" }, ...categories.map((c) => ({ value: c.id, label: c.name }))]}
            hint={category?.requires_movie ? `${category.name} posts need a linked movie to publish.` : undefined}
          />
          <div className="sm:col-span-2">
            <TextAreaField
              label={LABELS.answer_line}
              name="answer_line"
              rows={2}
              maxLength={220}
              defaultValue={initial.answer_line}
              error={e.answer_line}
              hint="Required to publish (30 to 220). The news in one sentence with its number and source."
            />
          </div>
          <div className="sm:col-span-2">
            <TextAreaField label={LABELS.excerpt} name="excerpt" rows={2} maxLength={300} defaultValue={initial.excerpt} error={e.excerpt} hint="Optional, for cards. Falls back to the answer line." />
          </div>
          <SelectField label={LABELS.language} name="language" defaultValue={initial.language} error={e.language} options={languages.map((l) => ({ value: l, label: l === "en" ? "English (en)" : l === "hi" ? "Hindi (hi)" : l }))} />
          <TextField label={LABELS.author_name} name="author_name" required maxLength={80} defaultValue={initial.author_name} error={e.author_name} />
          <div className="sm:col-span-2">
            <CheckboxField label={LABELS.featured} name="featured" defaultChecked={initial.featured} error={e.featured} />
          </div>
        </div>
      </Section>

      <Section id="body" title="2. Body">
        <MarkdownField
          label={LABELS.body_md}
          name="body_md"
          defaultValue={initial.body_md}
          error={e.body_md}
          required
          allowlist={allowlist}
          minWords={category?.min_words}
          onEdit={bodyEdited}
        />
        <TextField
          label={LABELS.top_embed_url}
          name="top_embed_url"
          type="url"
          inputMode="url"
          defaultValue={initial.top_embed_url}
          error={e.top_embed_url}
          hint={`Optional. Allowed sites: ${allowlist.join(", ")}.`}
        />
      </Section>

      <Section id="linked" title="3. Linked content">
        <LinkedPicker
          label="Linked movies"
          prefix="post_movies"
          field="movie_id"
          search={searchMovies}
          initial={initial.movies}
          error={e.post_movies}
          primaryLabel="Primary movie"
          hint="The first movie is the primary one."
        />
        <LinkedPicker label="Linked people" prefix="post_people" field="person_id" search={searchPeople} initial={initial.people} error={e.post_people} />
        {moods.length > 0 && (
          <fieldset aria-describedby="mood_ids-hint">
            <legend className="text-sm font-medium">Mood tags</legend>
            <p id="mood_ids-hint" className="mt-1 text-xs text-muted-foreground">
              Optional. The post shows on these mood pages under related reading.
            </p>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
              {moods.map((m) => (
                <label key={m.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="mood_ids" value={m.id} defaultChecked={initial.mood_ids.includes(m.id)} className="size-4 rounded border-input accent-primary" />
                  {m.name}
                  {m.status !== "published" && <span className="text-xs text-muted-foreground">({m.status})</span>}
                </label>
              ))}
            </div>
          </fieldset>
        )}
      </Section>

      <Section id="verdict" title={'4. Verdict box ("Should you watch?")'}>
        <TextAreaField label={LABELS.verdict_md} name="verdict_md" rows={3} maxLength={280} defaultValue={initial.verdict_md} error={e.verdict_md} hint="Optional." />
        <TextField
          label={LABELS.where_to_watch_note}
          name="where_to_watch_note"
          maxLength={120}
          defaultValue={initial.where_to_watch_note}
          error={e.where_to_watch_note}
          hint="Optional. The page also shows the primary movie's live platforms."
        />
        <p className="text-sm text-muted-foreground">Mood tags arrive with Mood picks in a later phase.</p>
      </Section>

      <Section id="cover" title="5. Cover image">
        <CoverField initial={initial.cover} error={e.cover_media_id} />
      </Section>

      <Section id="sources" title="6. Sources" description="At least one is needed to publish. They show on the page in this order.">
        <SourceRows prefix="sources" initial={initial.sources} errors={e} today={today} />
      </Section>

      <Section id="ai" title="7. AI disclosure">
        <CheckboxField label={LABELS.ai_assisted} name="ai_assisted" defaultChecked={initial.ai_assisted} error={e.ai_assisted} />
        <TextField label={LABELS.ai_note} name="ai_note" maxLength={160} defaultValue={initial.ai_note} error={e.ai_note} />
      </Section>

      <Section id="instagram" title="8. Instagram helper" description="Internal only. Never shown on the site.">
        <TextAreaField label={LABELS.ig_caption} name="ig_caption" rows={4} maxLength={2200} defaultValue={initial.ig_caption} error={e.ig_caption} />
        <TextAreaField label={LABELS.reel_outline} name="reel_outline" rows={4} maxLength={1000} defaultValue={initial.reel_outline} error={e.reel_outline} />
      </Section>

      <Section id="seo" title="9. SEO">
        <SeoFields values={initial.seo} errors={e} schemaOptions={["NewsArticle", "Article"]} />
      </Section>

      <Section id="publishing" title="10. Publishing">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span>Status:</span>
          <StatusBadge status={initial.status} />
          {initial.ready_for_review && initial.status === "draft" && <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium">Ready for review</span>}
          {initial.status === "scheduled" && initial.publish_at && <span>Goes live at {formatIST(initial.publish_at)}</span>}
        </div>
        {!live && (
          <div className="grid gap-5 sm:grid-cols-2">
            <DateField label={LABELS.publish_date} name="publish_date" defaultValue={initial.publish_date} error={e.publish_date} hint="Only for Schedule. YYYY-MM-DD." />
            <TextField label={LABELS.publish_time} name="publish_time" placeholder="HH:MM" inputMode="numeric" defaultValue={initial.publish_time} error={e.publish_time} hint="24-hour, India time, for example 18:30." />
          </div>
        )}
        {live && (
          <div className="space-y-4">
            <div>
              <div className="flex items-start gap-2.5">
                <input
                  id="material_update"
                  name="material_update"
                  type="checkbox"
                  checked={material}
                  onChange={(ev) => {
                    materialTouched.current = true;
                    setMaterial(ev.target.checked);
                  }}
                  className="mt-0.5 size-4 shrink-0 rounded border-input accent-primary"
                />
                <label htmlFor="material_update" className="text-sm leading-5">
                  {LABELS.material_update}
                </label>
              </div>
              <p className="mt-1 pl-6.5 text-xs text-muted-foreground">Ticked automatically when you edit the body. When ticked, the public &quot;Updated&quot; date changes.</p>
            </div>
            <div>
              <div className="flex items-start gap-2.5">
                <input
                  id="is_correction"
                  name="is_correction"
                  type="checkbox"
                  checked={isCorrection}
                  onChange={(ev) => setIsCorrection(ev.target.checked)}
                  className="mt-0.5 size-4 shrink-0 rounded border-input accent-primary"
                />
                <label htmlFor="is_correction" className="text-sm leading-5">
                  {LABELS.is_correction}
                </label>
              </div>
            </div>
            {isCorrection && (
              <TextAreaField label={LABELS.correction_note} name="correction_note" rows={2} maxLength={300} required error={e.correction_note} hint="Shown on the post and on /corrections. 10 to 300 characters." />
            )}
          </div>
        )}
        {initial.id && (
          <div className="flex flex-wrap items-center gap-3 border-t pt-4 text-sm">
            <span className="text-muted-foreground">{previewCount ? `${previewCount} active preview link(s).` : "No active preview links."}</span>
            {previewCount > 0 && (
              <IntentButton intent="revoke_previews" pending={pending} testId="revoke-previews">
                Revoke preview links
              </IntentButton>
            )}
          </div>
        )}
      </Section>

      {initial.id && (
        <Section id="history" title="11. History" description="Last 20 versions of the title, answer line and body.">
          <History revisions={revisions} live={live} />
        </Section>
      )}

      <EditorActions
        status={initial.status}
        isNew={!initial.id}
        pending={pending}
        canReady
        canSchedule
        note={pending ? "Saving…" : state.note}
      />
      <ChecklistDialog state={state} pending={pending} />
    </form>
  );
}
