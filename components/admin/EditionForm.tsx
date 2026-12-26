"use client";

import { SelectField, TextAreaField, TextField } from "@/components/admin/Field";
import { ActionBar, DateField, IntentButton, Section } from "@/components/admin/editor/EditorBits";
import { EditorBanner } from "@/components/admin/editor/EditorActions";
import { SEO_LABELS, SeoFields, type SeoValues } from "@/components/admin/editor/SeoFields";
import { useEditorForm } from "@/components/admin/editor/useEditorForm";
import { saveEdition } from "@/app/admin/(panel)/edition-actions";

export type EditionValues = {
  title: string;
  intro_md: string;
  picks: string[];
  publish_date: string;
  publish_time: string;
  seo: SeoValues;
};

const LABELS: Record<string, string> = {
  title: "Title",
  intro_md: "Intro",
  publish_date: "Publish date (IST)",
  publish_time: "Publish time (IST)",
  ...SEO_LABELS,
};

/** Weekly OTT edition (PRD 8.10), songs week edition (8.13) and month edition (8.11). */
export function EditionForm({
  editionType,
  periodStart,
  status,
  initial,
  pickOptions,
}: {
  editionType: "ott_week" | "songs_week" | "releases_month";
  periodStart: string;
  status: string | null;
  initial: EditionValues;
  /** Releases or charted songs of the week, for Top picks (weekly only). */
  pickOptions?: { value: string; label: string }[];
}) {
  const { state, onSubmit, onKeyDown, pending } = useEditorForm(saveEdition);
  const e = state.fieldErrors ?? {};
  const live = status === "published";
  const labelFor = (name: string) => LABELS[name] ?? (name.startsWith("pick_") ? `Top pick ${Number(name.slice(5)) + 1}` : undefined);

  return (
    <form onSubmit={onSubmit} onKeyDown={onKeyDown} className="space-y-6" noValidate>
      <input type="hidden" name="edition_type" value={editionType} />
      <input type="hidden" name="period_start" value={periodStart} />
      <EditorBanner state={state} labels={labelFor} />
      {state.status === "success" && state.liveUrl && (
        <p className="text-sm">
          Live at{" "}
          <a href={state.liveUrl} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-4">
            {state.liveUrl}
          </a>
        </p>
      )}

      <Section id="content" title="1. Title and intro">
        <TextField label={LABELS.title} name="title" required maxLength={120} defaultValue={initial.title} error={e.title} />
        <TextAreaField
          label={LABELS.intro_md}
          name="intro_md"
          rows={6}
          maxLength={1200}
          defaultValue={initial.intro_md}
          error={e.intro_md}
          hint="In our own words. 80 to 1,200 characters to publish. Markdown links work."
        />
      </Section>

      {pickOptions && (
        <Section id="picks" title="2. Top picks" description={`Optional, up to 5, in order. ${editionType === "songs_week" ? "Only songs on a chart this week can be picked." : "Only releases with an exact day in this week can be picked."}`}>
          {pickOptions.length === 0 ? (
            <p className="text-sm text-muted-foreground">{editionType === "songs_week" ? "No chart positions for this week yet." : "No releases in this week yet."}</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {Array.from({ length: 5 }, (_, i) => (
                <SelectField
                  key={i}
                  label={`Top pick ${i + 1}`}
                  name={`pick_${i}`}
                  defaultValue={state.values?.[`pick_${i}`] ?? initial.picks[i] ?? ""}
                  error={e[`pick_${i}`]}
                  options={[{ value: "", label: "None" }, ...pickOptions]}
                />
              ))}
            </div>
          )}
        </Section>
      )}

      <Section id="seo" title={pickOptions ? "3. SEO" : "2. SEO"}>
        <SeoFields values={initial.seo} errors={e} schemaOptions={["ItemList", "CollectionPage"]} />
      </Section>

      {!live && (
        <Section id="schedule" title={pickOptions ? "4. Schedule" : "3. Schedule"} description={`Only for Schedule. ${editionType === "songs_week" ? "Songs editions usually go live on the Monday." : "Weekly editions usually go live on the Friday at 00:05 IST."}`}>
          <div className="grid gap-4 sm:grid-cols-2">
            <DateField label={LABELS.publish_date} name="publish_date" defaultValue={initial.publish_date} error={e.publish_date} />
            <TextField label={LABELS.publish_time} name="publish_time" defaultValue={initial.publish_time} error={e.publish_time} placeholder="HH:MM" inputMode="numeric" hint="24-hour, IST." />
          </div>
        </Section>
      )}

      <ActionBar>
        {!live && (
          <IntentButton intent="save" pending={pending} testId="save-draft">
            Save draft
          </IntentButton>
        )}
        {!live && (
          <IntentButton intent="preview" pending={pending} testId="preview">
            Preview
          </IntentButton>
        )}
        {!live && (
          <IntentButton intent="schedule" pending={pending} testId="schedule">
            Schedule
          </IntentButton>
        )}
        {live ? (
          <IntentButton intent="update" pending={pending} variant="primary" testId="update">
            Update
          </IntentButton>
        ) : (
          <IntentButton intent="publish" pending={pending} variant="primary" testId="publish">
            Publish
          </IntentButton>
        )}
        {(live || status === "scheduled") && (
          <IntentButton intent="unpublish" pending={pending} testId="unpublish">
            Unpublish
          </IntentButton>
        )}
      </ActionBar>
    </form>
  );
}
