"use client";

import { idle } from "@/lib/form";
import { TextAreaField, TextField } from "@/components/admin/Field";
import { Section } from "@/components/admin/editor/EditorBits";
import { useEditorForm } from "@/components/admin/editor/useEditorForm";
import { ChecklistDialog } from "@/components/admin/editor/ChecklistDialog";
import { EditorActions, EditorBanner } from "@/components/admin/editor/EditorActions";
import { SEO_LABELS, SeoFields, type SeoValues } from "@/components/admin/editor/SeoFields";
import { labelsWithRows } from "@/lib/admin/picker-items";
import { saveMood } from "./actions";

export type MoodValues = {
  id?: string;
  status: string;
  name: string;
  slug: string;
  tagline: string;
  sort_order: string;
  intro_md: string;
  seo: SeoValues;
};

const LABELS = {
  name: "Mood name",
  slug: "Slug",
  tagline: "Tagline",
  sort_order: "Order on the mood picker",
  intro_md: "Intro",
  ...SEO_LABELS,
};

/** PRD 8.12 mood editor (the picks are managed below the form). */
export function MoodForm({ initial, saved }: { initial: MoodValues; saved?: boolean }) {
  const { state, onSubmit, onKeyDown, pending } = useEditorForm(saveMood, saved ? { status: "success", message: "Draft saved." } : idle);
  const e = state.fieldErrors ?? {};
  const live = initial.status === "published";

  return (
    <form onSubmit={onSubmit} onKeyDown={onKeyDown} className="space-y-6" noValidate>
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <EditorBanner state={state} labels={labelsWithRows(LABELS)} />

      <Section id="basics" title="Basics">
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField label={LABELS.name} name="name" required maxLength={60} defaultValue={initial.name} error={e.name} hint="For example Feel-good or Date night." />
          <TextField
            label={LABELS.slug}
            name="slug"
            defaultValue={initial.slug}
            error={e.slug}
            hint={live ? "This page is live. Changing the slug creates a 301 redirect from the old URL." : "Leave empty to make one from the name."}
          />
          <TextField label={LABELS.tagline} name="tagline" maxLength={120} defaultValue={initial.tagline} error={e.tagline} hint={'Shown on the mood picker, for example "Feeling low? Have a good cry".'} />
          <TextField label={LABELS.sort_order} name="sort_order" inputMode="numeric" defaultValue={initial.sort_order} error={e.sort_order} hint="Lower numbers come first." />
          <div className="sm:col-span-2">
            <TextAreaField
              label={LABELS.intro_md}
              name="intro_md"
              rows={5}
              maxLength={1000}
              defaultValue={initial.intro_md}
              error={e.intro_md}
              hint="Required to publish: 80 to 1,000 characters, own words, Markdown."
            />
          </div>
        </div>
      </Section>

      <Section id="seo" title="SEO" description="The public page lists the picks as an ItemList.">
        <SeoFields values={initial.seo} errors={e} schemaOptions={["ItemList", "CollectionPage"]} />
      </Section>

      <EditorActions status={initial.status} isNew={!initial.id} pending={pending} note={initial.id ? "A mood publishes once it has at least 5 live picks." : undefined} />
      <ChecklistDialog state={state} pending={pending} />
    </form>
  );
}
